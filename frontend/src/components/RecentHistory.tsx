import { useEffect, useState } from "react";

import RouteLink from "./RouteLink";
import TrackRow from "./TrackRow";
import type { HistoryItem } from "../schemas/history";
import { ApiRequestError } from "../services/api-client";
import { getHistoryService } from "../services/history-service";
import { usePlayerStore } from "../stores/playerStore";

export default function RecentHistory({
  navigate,
}: {
  navigate: (path: string) => void;
}) {
  const player = usePlayerStore();
  const [items, setItems] = useState<HistoryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [requiresLogin, setRequiresLogin] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    void getHistoryService().list(50, undefined, controller.signal).then((page) => {
      setItems(page.items);
      setLoading(false);
    }).catch((requestError: unknown) => {
      if (controller.signal.aborted) {
        return;
      }
      if (requestError instanceof ApiRequestError && requestError.status === 401) {
        setRequiresLogin(true);
      } else {
        setError(requestError instanceof ApiRequestError
          ? requestError.message
          : "No se pudo cargar el historial reciente.");
      }
      setLoading(false);
    });
    return () => controller.abort();
  }, [player.historyRevision]);

  return (
    <section className="recent-section" aria-labelledby="recent-heading">
      <div className="collection-heading">
        <div>
          <p className="eyebrow">Sigue donde lo dejaste</p>
          <h2 id="recent-heading">Reproducido recientemente</h2>
        </div>
      </div>
      {loading && <p role="status">Cargando historial…</p>}
      {requiresLogin && (
        <p className="section-description">
          <RouteLink href="/login" navigate={navigate}>Inicia sesión</RouteLink>
          {" "}para consultar tus últimas reproducciones.
        </p>
      )}
      {error && <p className="notice notice-error" role="alert">{error}</p>}
      {!loading && !requiresLogin && !error && items.length === 0 && (
        <p className="empty-state">Todavía no has reproducido ninguna pista.</p>
      )}
      {!loading && items.length > 0 && (
        <ul className="track-list" aria-label="Pistas reproducidas recientemente">
          {items.map((item) => <TrackRow key={item.id} track={item.track} />)}
        </ul>
      )}
    </section>
  );
}
