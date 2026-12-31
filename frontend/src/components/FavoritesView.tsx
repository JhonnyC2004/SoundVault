import { useEffect, useState } from "react";

import { IconHeartFilled } from "./Icons";
import RouteLink from "./RouteLink";
import TrackRow from "./TrackRow";
import type { PublicTrack } from "../schemas/track";
import { ApiRequestError } from "../services/api-client";
import { getAuthService } from "../services/auth-service";
import { getFavoriteService } from "../services/favorite-service";
import { useAuthStore } from "../stores/authStore";
import { getFavoritesStore } from "../stores/favoritesStore";
import { showToast } from "../stores/toastStore";

export default function FavoritesView({
  navigate,
}: {
  navigate: (path: string) => void;
}) {
  const auth = useAuthStore();
  const [tracks, setTracks] = useState<PublicTrack[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(auth.status === "checking");
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [retryKey, setRetryKey] = useState(0);

  useEffect(() => {
    if (auth.status !== "authenticated") {
      setTracks([]);
      setNextCursor(null);
      setLoading(auth.status === "checking");
      setError(null);
      return;
    }

    const controller = new AbortController();
    setLoading(true);
    setError(null);
    void getFavoriteService().list(100, undefined, controller.signal).then((page) => {
      setTracks(page.items);
      setNextCursor(page.nextCursor);
      setLoading(false);
    }).catch((requestError: unknown) => {
      if (controller.signal.aborted) {
        return;
      }
      if (requestError instanceof ApiRequestError && requestError.status === 401) {
        getAuthService().markUnauthenticated();
      } else {
        setError(requestError instanceof ApiRequestError
          ? requestError.message
          : "No se pudieron cargar los favoritos.");
      }
      setLoading(false);
    });
    return () => controller.abort();
  }, [auth.status, retryKey]);

  const removeFavorite = (removedTrack: PublicTrack, removedIndex: number): void => {
    setError(null);
    void getFavoriteService().remove(removedTrack.id).then(() => {
      getFavoritesStore().markRemoved(removedTrack.id);
      setTracks((current) => current.filter((track) => track.id !== removedTrack.id));
      showToast(`Quitada de favoritos: ${removedTrack.title}`, {
        action: {
          label: "Deshacer",
          onAction: () => {
            void getFavoriteService().add(removedTrack.id).then(() => {
              getFavoritesStore().markAdded(removedTrack.id);
              setTracks((current) => {
                if (current.some((track) => track.id === removedTrack.id)) {
                  return current;
                }
                const next = [...current];
                next.splice(Math.min(removedIndex, next.length), 0, removedTrack);
                return next;
              });
              showToast(`Restaurada en favoritos: ${removedTrack.title}`);
            }).catch(() => {
              showToast("No se pudo restaurar el favorito.");
            });
          },
        },
      });
    }).catch((requestError: unknown) => {
      if (requestError instanceof ApiRequestError && requestError.status === 401) {
        getAuthService().markUnauthenticated();
      } else {
        setError(requestError instanceof ApiRequestError
          ? requestError.message
          : "No se pudo quitar el favorito.");
      }
    });
  };

  const loadMore = (): void => {
    if (!nextCursor || loadingMore) {
      return;
    }
    setLoadingMore(true);
    setError(null);
    void getFavoriteService().list(100, nextCursor).then((page) => {
      setTracks((current) => [...current, ...page.items]);
      setNextCursor(page.nextCursor);
    }).catch((requestError: unknown) => {
      if (requestError instanceof ApiRequestError && requestError.status === 401) {
        getAuthService().markUnauthenticated();
      } else {
        setError(requestError instanceof ApiRequestError
          ? requestError.message
          : "No se pudieron cargar más favoritos.");
      }
    }).finally(() => setLoadingMore(false));
  };

  return (
    <section aria-labelledby="favorites-heading">
      <div className="section-heading">
        <h1 id="favorites-heading">Favoritos</h1>
        {auth.status === "authenticated" && !loading && tracks.length > 0 && (
          <span className="section-count">
            {tracks.length} {tracks.length === 1 ? "pista" : "pistas"}
          </span>
        )}
      </div>
      {auth.status === "anonymous" && (
        <p className="empty-state">
          Inicia sesión para consultar y administrar tus pistas favoritas.{" "}
          <RouteLink href="/login" navigate={navigate}>Iniciar sesión</RouteLink>
        </p>
      )}
      {auth.status === "unavailable" && (
        <div className="notice notice-error notice-with-action" role="alert">
          <span>No se pudo verificar tu sesión. Comprueba la conexión e inténtalo de nuevo.</span>
          <button
            type="button"
            className="button button-secondary"
            onClick={() => void getAuthService().refresh()}
          >
            Reintentar
          </button>
        </div>
      )}
      {error && (
        <div className="notice notice-error notice-with-action" role="alert">
          <span>{error}</span>
          <button
            type="button"
            className="button button-secondary"
            onClick={() => setRetryKey((prev) => prev + 1)}
          >
            Reintentar
          </button>
        </div>
      )}
      {auth.status === "checking" && <p role="status">Comprobando sesión…</p>}
      {auth.status === "authenticated" && loading && <p role="status">Cargando favoritos…</p>}
      {auth.status === "authenticated" && !loading && !error && tracks.length === 0 && (
        <div className="empty-state">
          <p>Aún no tienes pistas favoritas.</p>
          <RouteLink href="/" navigate={navigate}>Explorar catálogo</RouteLink>
        </div>
      )}
      {auth.status === "authenticated" && !loading && tracks.length > 0 && (
        <>
          <ul className="track-list" aria-label="Pistas favoritas">
            {tracks.map((track, index) => (
              <TrackRow
                key={track.id}
                track={track}
                navigate={navigate}
                showFavorite={false}
                showAddToQueue
                actions={(
                  <button
                    type="button"
                    className="icon-button active-control"
                    aria-label={`Quitar ${track.title} de favoritos`}
                    aria-pressed="true"
                    onClick={() => removeFavorite(track, index)}
                  >
                    <IconHeartFilled size={18} />
                  </button>
                )}
              />
            ))}
          </ul>
          {nextCursor && (
            <button
              type="button"
              className="button button-secondary load-more"
              disabled={loadingMore}
              onClick={loadMore}
            >
              {loadingMore ? "Cargando…" : "Cargar más"}
            </button>
          )}
        </>
      )}
    </section>
  );
}
