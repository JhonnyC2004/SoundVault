import { useEffect, useState } from "react";
import { createPortal } from "react-dom";

import { useAccessibleDialog } from "../hooks/useAccessibleDialog";
import type { PlaylistSummary } from "../schemas/playlist";
import type { PublicTrack } from "../schemas/track";
import { ApiRequestError } from "../services/api-client";
import { getAuthService } from "../services/auth-service";
import { getPlaylistService } from "../services/playlist-service";
import { showToast } from "../stores/toastStore";
import { formatPlaylistRole } from "../utils/labels";
import { IconPlus, IconX } from "./Icons";

export interface AddToPlaylistSheetProps {
  open: boolean;
  track: PublicTrack | null;
  onClose: () => void;
}

export default function AddToPlaylistSheet({
  open,
  track,
  onClose,
}: AddToPlaylistSheetProps) {
  const [playlists, setPlaylists] = useState<PlaylistSummary[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [retryKey, setRetryKey] = useState(0);

  const dialogRef = useAccessibleDialog({ open, onClose });

  useEffect(() => {
    if (!open || !track) {
      return undefined;
    }
    const controller = new AbortController();
    setLoading(true);
    setLoadError(null);
    setActionError(null);
    setSavingId(null);

    void getPlaylistService()
      .list(100, undefined, controller.signal)
      .then((page) => {
        if (controller.signal.aborted) {
          return;
        }
        const editable = page.items.filter(
          (item) => item.role === "OWNER" || item.role === "EDITOR",
        );
        setPlaylists(editable);
        setLoading(false);
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) {
          return;
        }
        if (error instanceof ApiRequestError && error.status === 401) {
          getAuthService().markUnauthenticated();
          onClose();
          return;
        }
        setLoadError(
          error instanceof ApiRequestError
            ? error.message
            : "No se pudieron cargar tus playlists.",
        );
        setLoading(false);
      });

    return () => controller.abort();
  }, [open, track, retryKey, onClose]);

  if (!open || !track) {
    return null;
  }

  const handleSelectPlaylist = (playlist: PlaylistSummary): void => {
    if (savingId !== null) {
      return;
    }
    setSavingId(playlist.id);
    setActionError(null);
    void getPlaylistService()
      .addTracks(playlist.id, [track.id])
      .then(() => {
        showToast(`Añadida «${track.title}» a «${playlist.name}».`);
        onClose();
      })
      .catch((error: unknown) => {
        if (error instanceof ApiRequestError && error.status === 401) {
          getAuthService().markUnauthenticated();
          onClose();
          return;
        }
        setActionError(
          error instanceof ApiRequestError
            ? error.message
            : "No se pudo añadir la pista a la playlist.",
        );
      })
      .finally(() => {
        setSavingId(null);
      });
  };

  return createPortal(
    <div
      className="eq-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="add-to-playlist-title"
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
    >
      <div ref={dialogRef} tabIndex={-1} className="eq-sheet playlist-picker-sheet">
        <header className="eq-header">
          <div>
            <h2 id="add-to-playlist-title">Añadir a playlist</h2>
            <span className="eq-subtitle">{track.title} · {track.artist.name}</span>
          </div>
          <button
            type="button"
            className="icon-button"
            aria-label="Cerrar selector de playlists"
            onClick={onClose}
          >
            <IconX size={20} />
          </button>
        </header>

        {loading && (
          <p className="status-feedback" role="status">Cargando tus playlists…</p>
        )}

        {loadError && (
          <div className="notice notice-error notice-with-action" role="alert">
            <span>{loadError}</span>
            <button
              type="button"
              className="button button-secondary"
              onClick={() => setRetryKey((prev) => prev + 1)}
            >
              Reintentar
            </button>
          </div>
        )}

        {actionError && (
          <p className="notice notice-error" role="alert">{actionError}</p>
        )}

        {!loading && !loadError && playlists.length === 0 && (
          <div className="empty-state">
            <p>No tienes playlists editables todavía. Crea una en tu Biblioteca para añadir pistas.</p>
            <button
              type="button"
              className="button button-secondary"
              onClick={() => {
                onClose();
                if (typeof window !== "undefined") {
                  window.history.pushState(null, "", "/library");
                  window.dispatchEvent(new PopStateEvent("popstate"));
                }
              }}
            >
              Ir a Biblioteca
            </button>
          </div>
        )}

        {!loading && !loadError && playlists.length > 0 && (
          <ul className="playlist-picker-list" aria-label="Playlists editables">
            {playlists.map((playlist) => {
              const isSaving = savingId === playlist.id;
              return (
                <li key={playlist.id}>
                  <button
                    type="button"
                    className="playlist-picker-btn"
                    disabled={savingId !== null}
                    onClick={() => handleSelectPlaylist(playlist)}
                  >
                    <span className="playlist-picker-meta">
                      <strong>{playlist.name}</strong>
                      <span>
                        {playlist.trackCount} {playlist.trackCount === 1 ? "pista" : "pistas"}
                        {" · "}
                        {formatPlaylistRole(playlist.role)}
                      </span>
                    </span>
                    <span className="playlist-picker-action" aria-hidden="true">
                      {isSaving ? "…" : <IconPlus size={18} />}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>,
    document.body,
  );
}
