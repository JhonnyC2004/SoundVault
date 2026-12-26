import { useState } from "react";

import type { PublicTrack } from "../schemas/track";
import { OfflineStorageError } from "../services/offline-storage";
import { getOfflineStore, useOfflineStore } from "../stores/offlineStore";
import ConfirmDialog from "./ConfirmDialog";
import { IconCheck, IconDownload, IconRotateCcw, IconX } from "./Icons";

function messageFor(error: unknown): string {
  if (error instanceof OfflineStorageError && error.code === "QUOTA_EXCEEDED") {
    return "No hay espacio estimado suficiente para esta descarga.";
  }
  if (error instanceof OfflineStorageError && error.code === "TRACK_NOT_AUTHORIZED") {
    return "No tienes permiso para descargar esta pista.";
  }
  return "No se pudo descargar la pista.";
}

export default function OfflineDownloadButton({ track }: { track: PublicTrack }) {
  const offline = useOfflineStore();
  const [error, setError] = useState<string | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const record = offline.tracks.find(({ trackId }) => trackId === track.id);
  const progress = offline.progress[track.id];
  const isComplete = record?.downloadState === "completed";
  const isError = record?.downloadState === "error";
  const isActive = record?.downloadState === "pending"
    || record?.downloadState === "downloading"
    || progress?.state === "pending"
    || progress?.state === "downloading";
  const percent = progress && progress.expectedBytes > 0
    ? Math.min(100, Math.floor(progress.bytesReceived / progress.expectedBytes * 100))
    : null;

  const download = (): void => {
    setError(null);
    void getOfflineStore().downloadTrack(track).catch((downloadError: unknown) => {
      setError(messageFor(downloadError));
      console.error("Offline track download failed.", downloadError);
    });
  };

  if (isComplete) {
    return (
      <>
        <button
          type="button"
          className="icon-button offline-download-button is-complete"
          aria-label={`Disponible offline. Quitar descarga de ${track.title}`}
          title="Disponible offline — clic para eliminar descarga"
          onClick={() => setConfirmOpen(true)}
        >
          <IconCheck size={17} />
        </button>
        {error && <span className="track-action-error" role="alert">{error}</span>}
        <ConfirmDialog
          open={confirmOpen}
          title="Eliminar descarga offline"
          message={`¿Eliminar la copia offline verificada de «${track.title}»? Podrás volver a descargarla cuando quieras.`}
          confirmLabel="Eliminar descarga"
          onCancel={() => setConfirmOpen(false)}
          onConfirm={() => {
            setConfirmOpen(false);
            void getOfflineStore().deleteTrack(track.id).catch((removeError: unknown) => {
              setError("No se pudo eliminar la descarga offline.");
              console.error("Offline track deletion failed.", removeError);
            });
          }}
        />
      </>
    );
  }

  return (
    <>
      <button
        type="button"
        className={isError
          ? "icon-button offline-download-button is-error"
          : "icon-button offline-download-button"}
        aria-label={isActive
          ? `Cancelar descarga de ${track.title}${percent !== null ? ` (${percent}%)` : ""}`
          : isError
            ? `Reintentar descarga de ${track.title}`
            : `Descargar ${track.title} para escuchar offline`}
        title={isActive
          ? `Cancelar descarga${percent !== null ? ` (${percent}%)` : ""}`
          : isError
            ? "Reintentar descarga offline"
            : "Descargar para escuchar offline"}
        onClick={() => {
          if (isActive) {
            getOfflineStore().cancelTrack(track.id);
          } else {
            download();
          }
        }}
      >
        {isActive ? (
          <>
            <IconX size={16} />
            {percent !== null && <span className="offline-dl-pct" aria-hidden="true">{percent}</span>}
          </>
        ) : isError ? (
          <IconRotateCcw size={16} />
        ) : (
          <IconDownload size={16} />
        )}
      </button>
      {error && <span className="track-action-error" role="alert">{error}</span>}
    </>
  );
}
