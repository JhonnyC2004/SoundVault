import { useState } from "react";

import type { PublicTrack } from "../schemas/track";
import { OfflineStorageError } from "../services/offline-storage";
import { getOfflineStore, useOfflineStore } from "../stores/offlineStore";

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
  const record = offline.tracks.find(({ trackId }) => trackId === track.id);
  const progress = offline.progress[track.id];
  const isComplete = record?.downloadState === "completed";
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
      <button className="icon-button offline-download-button" disabled>
        Disponible offline
      </button>
    );
  }

  return (
    <>
      <button
        className="icon-button offline-download-button"
        aria-label={isActive
          ? `Cancelar descarga de ${track.title}`
          : record?.downloadState === "error"
            ? `Reintentar descarga de ${track.title}`
            : `Descargar ${track.title} para escuchar offline`}
        onClick={() => {
          if (isActive) {
            getOfflineStore().cancelTrack(track.id);
          } else {
            download();
          }
        }}
      >
        {isActive
          ? percent === null ? "Cancelar" : `Cancelar ${percent}%`
          : record?.downloadState === "error" ? "Reintentar" : "Descargar"}
      </button>
      {error && <span className="track-action-error" role="alert">{error}</span>}
    </>
  );
}
