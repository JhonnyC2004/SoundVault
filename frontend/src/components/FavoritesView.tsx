import { useEffect, useState } from "react";

import RouteLink from "./RouteLink";
import TrackRow from "./TrackRow";
import type { PublicTrack } from "../schemas/track";
import { ApiRequestError } from "../services/api-client";
import { getFavoriteService } from "../services/favorite-service";

export default function FavoritesView({
  navigate,
}: {
  navigate: (path: string) => void;
}) {
  const [tracks, setTracks] = useState<PublicTrack[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    void getFavoriteService().list(100, undefined, controller.signal).then((page) => {
      setTracks(page.items);
      setNextCursor(page.nextCursor);
      setLoading(false);
    }).catch((requestError: unknown) => {
      if (!controller.signal.aborted) {
        setError(requestError instanceof ApiRequestError
          ? requestError.message
          : "No se pudieron cargar los favoritos.");
        setLoading(false);
      }
    });
    return () => controller.abort();
  }, []);

  const removeFavorite = (trackId: string): void => {
    setError(null);
    void getFavoriteService().remove(trackId).then(() => {
      setTracks((current) => current.filter((track) => track.id !== trackId));
    }).catch((requestError: unknown) => {
      setError(requestError instanceof ApiRequestError
        ? requestError.message
        : "No se pudo quitar el favorito.");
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
      setError(requestError instanceof ApiRequestError
        ? requestError.message
        : "No se pudieron cargar más favoritos.");
    }).finally(() => setLoadingMore(false));
  };

  return (
    <section aria-labelledby="favorites-heading">
      <p className="eyebrow">Tu colección</p>
      <h1 id="favorites-heading">Favoritos</h1>
      <p className="section-description">Las pistas que has guardado.</p>
      {error && <p className="notice notice-error" role="alert">{error}</p>}
      {loading && <p role="status">Cargando favoritos…</p>}
      {!loading && !error && tracks.length === 0 && (
        <div className="empty-state">
          <p>Aún no tienes pistas favoritas.</p>
          <RouteLink href="/" navigate={navigate}>Explorar catálogo</RouteLink>
        </div>
      )}
      {!loading && tracks.length > 0 && (
        <>
          <ul className="track-list" aria-label="Pistas favoritas">
            {tracks.map((track) => (
              <TrackRow
                key={track.id}
                track={track}
                showFavorite={false}
                actions={(
                  <button
                    className="icon-button"
                    aria-label={`Quitar ${track.title} de favoritos`}
                    onClick={() => removeFavorite(track.id)}
                  >
                    ×
                  </button>
                )}
              />
            ))}
          </ul>
          {nextCursor && (
            <button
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
