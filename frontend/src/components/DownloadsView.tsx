import { useEffect, useState } from "react";

import type { PublicTrack } from "../schemas/track";
import { getCatalogService } from "../services/catalog-service";
import { getOfflineStore, useOfflineStore } from "../stores/offlineStore";
import { formatDownloadErrorCode } from "../utils/labels";
import TrackRow from "./TrackRow";

function formatBytes(bytes: number | null): string {
  if (bytes === null) {
    return "No disponible";
  }
  if (bytes < 1024) {
    return `${bytes} B`;
  }
  const units = ["KB", "MB", "GB", "TB"];
  let value = bytes / 1024;
  let unitIndex = 0;
  while (value >= 1024 && unitIndex < units.length - 1) {
    value /= 1024;
    unitIndex += 1;
  }
  return `${value.toFixed(1)} ${units[unitIndex]}`;
}

function downloadLabel(state: string): string {
  switch (state) {
    case "pending":
      return "Pendiente";
    case "downloading":
      return "Descargando";
    case "completed":
      return "Disponible offline";
    default:
      return "Error";
  }
}

export default function DownloadsView() {
  const offline = useOfflineStore();
  const [catalogTracks, setCatalogTracks] = useState<PublicTrack[]>([]);
  const [catalogError, setCatalogError] = useState<string | null>(null);
  const [persistenceMessage, setPersistenceMessage] = useState<string | null>(null);
  const [retryKey, setRetryKey] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    void getCatalogService().listTracks(controller.signal).then((tracks) => {
      setCatalogTracks(tracks);
      setCatalogError(null);
    }).catch((error: unknown) => {
      if (!controller.signal.aborted) {
        setCatalogTracks(getOfflineStore().getSnapshot().tracks
          .filter(({ downloadState }) => downloadState === "completed")
          .map(({ track }) => track));
        setCatalogError(offline.isOnline
          ? "No se pudo cargar el catálogo de descargas."
          : null);
        console.error("Download catalog request failed.", error);
      }
    });
    return () => controller.abort();
  }, [offline.initialized, offline.isOnline, retryKey]);

  const requestPersistence = (): void => {
    setPersistenceMessage(null);
    void getOfflineStore().requestPersistentStorage().then((persisted) => {
      setPersistenceMessage(persisted === null
        ? "Este navegador no permite solicitar almacenamiento persistente."
        : persisted
          ? "El navegador conservará los datos offline mientras sea posible."
          : "El navegador no concedió almacenamiento persistente; puede desalojar datos.");
    }).catch((error: unknown) => {
      setPersistenceMessage("No se pudo solicitar almacenamiento persistente.");
      console.error("Persistent storage request failed.", error);
    });
  };

  const completed = offline.tracks.filter(({ downloadState }) => downloadState === "completed");
  const otherDownloads = offline.tracks.filter(({ downloadState }) => downloadState !== "completed");
  const downloadedIds = new Set(completed.map(({ trackId }) => trackId));
  const candidates = catalogTracks.filter(({ id }) => !downloadedIds.has(id));

  return (
    <section aria-labelledby="downloads-heading">
      <p className="eyebrow">Música disponible sin conexión</p>
      <h1 id="downloads-heading">Descargas offline</h1>
      <p className="section-description">
        Las pistas solo aparecen disponibles después de guardar y verificar sus bytes.
      </p>
      {!offline.isOnline && (
        <p className="notice" role="status">Sin conexión. Solo se reproducen pistas verificadas y descargadas.</p>
      )}
      {offline.isCheckingConnection && <p role="status">Verificando conexión…</p>}
      {offline.error && <p className="notice notice-error" role="alert">{offline.error}</p>}
      {catalogError && (
        <div className="notice notice-error notice-with-action" role="alert">
          <span>{catalogError}</span>
          <button
            type="button"
            className="button button-secondary"
            onClick={() => setRetryKey((prev) => prev + 1)}
          >
            Reintentar
          </button>
        </div>
      )}

      <section className="storage-summary" aria-labelledby="storage-heading">
        <div>
          <h2 id="storage-heading">Almacenamiento</h2>
          <p>
            Descargas verificadas: {formatBytes(offline.storage.storedBytes)}
            {" · "}Uso del navegador: {formatBytes(offline.storage.browserUsageBytes)}
            {" · "}Cuota estimada: {formatBytes(offline.storage.quotaBytes)}
          </p>
          <p>Espacio disponible estimado: {formatBytes(offline.storage.availableBytes)}.</p>
        </div>
        <button className="button button-secondary" onClick={requestPersistence}>
          Solicitar conservación
        </button>
      </section>
      {persistenceMessage && <p className="notice" role="status">{persistenceMessage}</p>}

      <div className="collection-heading">
        <h2>Disponibles offline</h2>
        <span>{completed.length} pistas · {formatBytes(offline.storage.storedBytes)}</span>
      </div>
      {completed.length === 0 && (
        <p className="empty-state">Todavía no hay descargas verificadas.</p>
      )}
      {completed.length > 0 && (
        <ul className="track-list" aria-label="Pistas disponibles offline">
          {completed.map((record) => (
            <TrackRow
              key={record.trackId}
              track={record.track}
              actions={(
                <button
                  className="icon-button"
                  aria-label={`Eliminar descarga offline de ${record.title}`}
                  onClick={() => {
                    if (window.confirm(`¿Eliminar la descarga offline de “${record.title}”?`)) {
                      void getOfflineStore().deleteTrack(record.trackId).catch((error: unknown) => {
                        console.error("Offline track deletion failed.", error);
                      });
                    }
                  }}
                >
                  Eliminar
                </button>
              )}
            />
          ))}
        </ul>
      )}

      {otherDownloads.length > 0 && (
        <>
          <div className="collection-heading">
            <h2>En curso y errores</h2>
          </div>
          <ul className="track-list" aria-label="Descargas pendientes y con errores">
            {otherDownloads.map((record) => {
              const progress = offline.progress[record.trackId];
              const percent = progress && progress.expectedBytes > 0
                ? Math.min(100, Math.floor(
                  progress.bytesReceived / progress.expectedBytes * 100,
                ))
                : null;
              return (
                <TrackRow
                  key={record.trackId}
                  track={record.track}
                  actions={(
                    <>
                      <span className={record.downloadState === "error" ? "notice-error" : ""}>
                        {downloadLabel(record.downloadState)}
                        {record.downloadState === "downloading" && percent !== null
                          ? ` ${percent}%`
                          : ""}
                        {record.errorCode ? ` · ${formatDownloadErrorCode(record.errorCode)}` : ""}
                      </span>
                      {record.downloadState === "error" && (
                        <button
                          className="icon-button"
                          aria-label={`Quitar descarga fallida de ${record.title}`}
                          onClick={() => {
                            void getOfflineStore().deleteTrack(record.trackId)
                              .catch((error: unknown) => {
                                console.error("Offline failed download removal failed.", error);
                              });
                          }}
                        >
                          Quitar
                        </button>
                      )}
                    </>
                  )}
                />
              );
            })}
          </ul>
        </>
      )}

      {offline.playlists.length > 0 && (
        <>
          <div className="collection-heading">
            <h2>Playlists offline</h2>
          </div>
          <ul className="playlist-list">
            {offline.playlists.map((playlist) => (
              <li key={playlist.playlistId}>
                <div className="offline-playlist-row">
                  <div>
                    <strong>{playlist.name}</strong>
                    <span>
                      {downloadLabel(playlist.downloadState)} · {playlist.expectedTrackCount} pistas
                      {playlist.errorCode ? ` · ${formatDownloadErrorCode(playlist.errorCode)}` : ""}
                    </span>
                  </div>
                  <button
                    className="icon-button"
                    aria-label={`Quitar playlist ${playlist.name} de descargas offline`}
                    onClick={() => {
                      if (window.confirm(`¿Quitar “${playlist.name}” de las playlists offline?`)) {
                        void getOfflineStore().deletePlaylist(playlist.playlistId)
                          .catch((error: unknown) => {
                            console.error("Offline playlist deletion failed.", error);
                          });
                      }
                    }}
                  >
                    Quitar
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </>
      )}

      <div className="collection-heading">
        <h2>Descargar pistas autorizadas</h2>
      </div>
      {candidates.length === 0 && !catalogError && completed.length === 0 && (
        <p role="status">No hay pistas disponibles para descargar.</p>
      )}
      {candidates.length > 0 && (
        <ul className="track-list" aria-label="Pistas que se pueden descargar">
          {candidates.map((track) => <TrackRow key={track.id} track={track} />)}
        </ul>
      )}
    </section>
  );
}
