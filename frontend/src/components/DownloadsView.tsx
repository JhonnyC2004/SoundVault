import { useEffect, useState } from "react";

import type { PublicTrack } from "../schemas/track";
import { getCatalogService } from "../services/catalog-service";
import { getOfflineStore, useOfflineStore } from "../stores/offlineStore";
import { showToast } from "../stores/toastStore";
import { formatDownloadErrorCode } from "../utils/labels";
import ConfirmDialog from "./ConfirmDialog";
import { openHelpModal } from "./HelpModal";
import TrackRow from "./TrackRow";

type PendingConfirm = {
  title: string;
  message: string;
  confirmLabel: string;
  action: () => void;
};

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

export default function DownloadsView({
  navigate,
}: {
  navigate?: (path: string) => void;
}) {
  const offline = useOfflineStore();
  const [catalogTracks, setCatalogTracks] = useState<PublicTrack[]>([]);
  const [catalogLoading, setCatalogLoading] = useState(true);
  const [catalogError, setCatalogError] = useState<string | null>(null);
  const [persistenceMessage, setPersistenceMessage] = useState<string | null>(null);
  const [filter, setFilter] = useState("");
  const [retryKey, setRetryKey] = useState(0);
  const [pendingConfirm, setPendingConfirm] = useState<PendingConfirm | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    setCatalogLoading(true);
    void getCatalogService().listTracks(controller.signal).then((tracks) => {
      setCatalogTracks(tracks);
      setCatalogError(null);
      setCatalogLoading(false);
    }).catch((error: unknown) => {
      if (!controller.signal.aborted) {
        setCatalogTracks(getOfflineStore().getSnapshot().tracks
          .filter(({ downloadState }) => downloadState === "completed")
          .map(({ track }) => track));
        setCatalogError(offline.isOnline
          ? "No se pudo cargar el catálogo de descargas."
          : null);
        setCatalogLoading(false);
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
          : "El navegador no concedió almacenamiento persistente; podría liberar este espacio si el dispositivo se queda sin almacenamiento.");
    }).catch((error: unknown) => {
      setPersistenceMessage("No se pudo solicitar almacenamiento persistente.");
      console.error("Persistent storage request failed.", error);
    });
  };

  const normalizedFilter = filter.trim().toLowerCase();
  const matchesFilter = (title: string, artist: string): boolean => (
    normalizedFilter.length === 0
    || title.toLowerCase().includes(normalizedFilter)
    || artist.toLowerCase().includes(normalizedFilter)
  );

  const completed = offline.tracks
    .filter(({ downloadState }) => downloadState === "completed")
    .filter((record) => matchesFilter(record.title, record.track.artist.name));
  const otherDownloads = offline.tracks.filter(({ downloadState }) => downloadState !== "completed");
  const downloadedIds = new Set(
    offline.tracks
      .filter(({ downloadState }) => downloadState === "completed")
      .map(({ trackId }) => trackId),
  );
  const candidates = catalogTracks
    .filter(({ id }) => !downloadedIds.has(id))
    .filter((track) => matchesFilter(track.title, track.artist.name));

  const storageRatio = offline.storage.quotaBytes && offline.storage.quotaBytes > 0 && offline.storage.browserUsageBytes !== null
    ? Math.min(100, Math.max(0, (offline.storage.browserUsageBytes / offline.storage.quotaBytes) * 100))
    : null;

  return (
    <section aria-labelledby="downloads-heading">
      <h1 id="downloads-heading">Descargas offline</h1>
      <p className="section-description">
        Aquí aparecen tus pistas verificadas de SoundVault para escuchar sin conexión.
        Los MP3 guardados desde Audius se guardan en tu dispositivo y tus archivos propios se abren en Música local.{" "}
        <button type="button" className="inline-help-link" onClick={() => openHelpModal("offline")}>
          ¿Cómo funciona?
        </button>
      </p>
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
        <div className="storage-summary-copy">
          <h2 id="storage-heading">Almacenamiento offline</h2>
          <p>
            Descargas verificadas: {formatBytes(offline.storage.storedBytes)}
            {" · "}Uso del navegador: {formatBytes(offline.storage.browserUsageBytes)}
            {" · "}Capacidad disponible: {formatBytes(offline.storage.availableBytes)}
          </p>
          {storageRatio !== null && (
            <div
              className="storage-bar"
              role="progressbar"
              aria-label="Espacio utilizado por el navegador"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={Math.round(storageRatio)}
            >
              <div className="storage-bar-fill" style={{ width: `${Math.max(2, storageRatio)}%` }} />
            </div>
          )}
          <small className="field-hint">
            Proteger descargas pide al navegador que no borre automáticamente tus pistas guardadas.
          </small>
        </div>
        <button type="button" className="button button-secondary" onClick={requestPersistence}>
          Proteger descargas offline
        </button>
      </section>
      {persistenceMessage && <p className="notice" role="status">{persistenceMessage}</p>}

      <label className="search-field downloads-filter">
        <span className="visually-hidden">Filtrar descargas y catálogo</span>
        <input
          type="search"
          placeholder="Filtrar por pista o artista"
          value={filter}
          onChange={(event) => setFilter(event.currentTarget.value)}
        />
      </label>

      <div className="collection-heading">
        <h2>Disponibles offline</h2>
        <span>
          {completed.length} {completed.length === 1 ? "pista" : "pistas"} · {formatBytes(offline.storage.storedBytes)}
        </span>
      </div>
      {completed.length === 0 && (
        <p className="empty-state">
          {normalizedFilter ? "No hay descargas que coincidan con tu filtro." : "Todavía no hay descargas verificadas."}
        </p>
      )}
      {completed.length > 0 && (
        <ul className="track-list" aria-label="Pistas disponibles offline">
          {completed.map((record) => (
            <TrackRow
              key={record.trackId}
              track={record.track}
              navigate={navigate}
              showDownload={false}
              showAddToQueue
              actions={(
                <>
                  <span className="offline-badge">Verificada</span>
                  <button
                    type="button"
                    className="button button-secondary button-sm"
                    aria-label={`Eliminar descarga offline de ${record.title}`}
                    onClick={() => setPendingConfirm({
                      title: "Eliminar descarga offline",
                      message: `¿Eliminar la descarga offline de «${record.title}»?`,
                      confirmLabel: "Eliminar",
                      action: () => {
                        void getOfflineStore().deleteTrack(record.trackId).catch((error: unknown) => {
                          console.error("Offline track deletion failed.", error);
                          showToast("No se pudo eliminar la descarga.");
                        });
                      },
                    })}
                  >
                    Eliminar
                  </button>
                </>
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
                  navigate={navigate}
                  showDownload={false}
                  actions={(
                    <>
                      <span className={record.downloadState === "error" ? "notice-error" : ""}>
                        {downloadLabel(record.downloadState)}
                        {record.downloadState === "downloading" && percent !== null
                          ? ` ${percent}%`
                          : ""}
                        {record.errorCode ? ` · ${formatDownloadErrorCode(record.errorCode)}` : ""}
                      </span>
                      {(record.downloadState === "downloading" || record.downloadState === "pending") && (
                        <button
                          type="button"
                          className="button button-secondary button-sm"
                          aria-label={`Cancelar descarga de ${record.title}`}
                          onClick={() => {
                            getOfflineStore().cancelTrack(record.trackId);
                            showToast(`Descarga cancelada: ${record.title}`);
                          }}
                        >
                          Cancelar
                        </button>
                      )}
                      {record.downloadState === "error" && (
                        <>
                          <button
                            type="button"
                            className="button button-secondary button-sm"
                            aria-label={`Reintentar descarga de ${record.title}`}
                            onClick={() => {
                              void getOfflineStore().downloadTrack(record.track)
                                .catch((error: unknown) => {
                                  console.error("Offline download retry failed.", error);
                                  showToast("No se pudo reintentar la descarga.");
                                });
                            }}
                          >
                            Reintentar
                          </button>
                          <button
                            type="button"
                            className="button button-secondary button-sm"
                            aria-label={`Quitar descarga fallida de ${record.title}`}
                            onClick={() => {
                              void getOfflineStore().deleteTrack(record.trackId)
                                .catch((error: unknown) => {
                                  console.error("Offline failed download removal failed.", error);
                                  showToast("No se pudo quitar la descarga fallida.");
                                });
                            }}
                          >
                            Quitar
                          </button>
                        </>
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
                    type="button"
                    className="button button-secondary button-sm"
                    aria-label={`Quitar playlist ${playlist.name} de descargas offline`}
                    onClick={() => setPendingConfirm({
                      title: "Quitar playlist offline",
                      message: `¿Quitar «${playlist.name}» de las playlists offline?`,
                      confirmLabel: "Quitar playlist",
                      action: () => {
                        void getOfflineStore().deletePlaylist(playlist.playlistId)
                          .catch((error: unknown) => {
                            console.error("Offline playlist deletion failed.", error);
                            showToast("No se pudo quitar la playlist offline.");
                          });
                      },
                    })}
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
      {catalogLoading && (
        <div className="skeleton-list" role="status" aria-label="Cargando pistas descargables">
          <div className="skeleton-row" />
          <div className="skeleton-row" />
        </div>
      )}
      {!catalogLoading && candidates.length === 0 && !catalogError && (
        <p role="status">
          {normalizedFilter ? "No hay pistas del catálogo que coincidan con tu filtro." : "No hay pistas adicionales disponibles para descargar."}
        </p>
      )}
      {!catalogLoading && candidates.length > 0 && (
        <ul className="track-list" aria-label="Pistas que se pueden descargar">
          {candidates.map((track) => (
            <TrackRow key={track.id} track={track} navigate={navigate} showAddToQueue />
          ))}
        </ul>
      )}

      <ConfirmDialog
        open={pendingConfirm !== null}
        title={pendingConfirm?.title ?? ""}
        message={pendingConfirm?.message ?? ""}
        confirmLabel={pendingConfirm?.confirmLabel ?? "Confirmar"}
        onCancel={() => setPendingConfirm(null)}
        onConfirm={() => {
          const action = pendingConfirm?.action;
          setPendingConfirm(null);
          action?.();
        }}
      />
    </section>
  );
}
