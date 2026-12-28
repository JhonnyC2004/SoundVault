import { useEffect, useState } from "react";

import RouteLink from "./RouteLink";
import TrackRow from "./TrackRow";
import type { HistoryItem } from "../schemas/history";
import { ApiRequestError } from "../services/api-client";
import { getAuthService } from "../services/auth-service";
import { getHistoryService } from "../services/history-service";
import { useAuthStore } from "../stores/authStore";
import { usePlayerStore } from "../stores/playerStore";

const INITIAL_VISIBLE_HISTORY = 6;

export default function RecentHistory({
  navigate,
}: {
  navigate: (path: string) => void;
}) {
  const auth = useAuthStore();
  const player = usePlayerStore();
  const [items, setItems] = useState<HistoryItem[]>([]);
  const [expanded, setExpanded] = useState(false);
  const [loading, setLoading] = useState(auth.status === "checking");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (auth.status !== "authenticated") {
      setItems([]);
      setLoading(auth.status === "checking");
      setError(null);
      return;
    }

    const controller = new AbortController();
    setLoading(true);
    setError(null);
    void getHistoryService().list(50, undefined, controller.signal).then((page) => {
      setItems(page.items);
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
          : "No se pudo cargar el historial reciente.");
      }
      setLoading(false);
    });
    return () => controller.abort();
  }, [auth.status, player.historyRevision]);

  const dedupedItems = items.filter((item, index) => (
    index === 0 || items[index - 1]?.track.id !== item.track.id
  ));

  return (
    <section className="recent-section" aria-labelledby="recent-heading">
      <div className="collection-heading">
        <div>
          <p className="eyebrow">Sigue donde lo dejaste</p>
          <h2 id="recent-heading">Reproducido recientemente</h2>
        </div>
      </div>
      {auth.status === "checking" && <p role="status">Comprobando sesión…</p>}
      {auth.status === "authenticated" && loading && <p role="status">Cargando historial…</p>}
      {auth.status === "anonymous" && (
        <p className="section-description">
          <RouteLink href="/login" navigate={navigate}>Inicia sesión</RouteLink>
          {" "}para consultar tus últimas reproducciones.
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
      {error && <p className="notice notice-error" role="alert">{error}</p>}
      {auth.status === "authenticated" && !loading && !error && dedupedItems.length === 0 && (
        <p className="empty-state">Todavía no has reproducido ninguna pista.</p>
      )}
      {auth.status === "authenticated" && !loading && dedupedItems.length > 0 && (
        <>
          <ul className="track-list" aria-label="Pistas reproducidas recientemente">
            {(expanded ? dedupedItems : dedupedItems.slice(0, INITIAL_VISIBLE_HISTORY)).map((item) => (
              <TrackRow
                key={item.id}
                track={item.track}
                navigate={navigate}
                showAddToQueue
              />
            ))}
          </ul>
          {dedupedItems.length > INITIAL_VISIBLE_HISTORY && (
            <div className="recent-expand-row">
              <button
                type="button"
                className="button button-secondary"
                aria-expanded={expanded}
                onClick={() => setExpanded((prev) => !prev)}
              >
                {expanded
                  ? "Mostrar menos"
                  : `Ver más (${dedupedItems.length - INITIAL_VISIBLE_HISTORY})`}
              </button>
            </div>
          )}
        </>
      )}
    </section>
  );
}
