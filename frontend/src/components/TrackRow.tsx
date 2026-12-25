import {
  useState,
  type LiHTMLAttributes,
  type ReactNode,
} from "react";

import type { PublicTrack } from "../schemas/track";
import { ApiRequestError } from "../services/api-client";
import { getFavoriteService } from "../services/favorite-service";
import { playerStore } from "../stores/playerStore";
import OfflineDownloadButton from "./OfflineDownloadButton";

function formatDuration(durationMs: number): string {
  const seconds = Math.floor(durationMs / 1000);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

function FavoriteAction({ track }: { track: PublicTrack }) {
  const [isFavorite, setIsFavorite] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const save = (): void => {
    setSaving(true);
    setError(null);
    const request = isFavorite
      ? getFavoriteService().remove(track.id)
      : getFavoriteService().add(track.id);
    void request.then(() => {
      setIsFavorite(!isFavorite);
    }).catch((requestError: unknown) => {
      setError(requestError instanceof ApiRequestError
        ? requestError.message
        : "No se pudo actualizar el favorito.");
    }).finally(() => setSaving(false));
  };

  return (
    <>
      <button
        className="icon-button"
        aria-label={isFavorite ? `Quitar ${track.title} de favoritos` : `Añadir ${track.title} a favoritos`}
        aria-pressed={isFavorite}
        disabled={saving}
        onClick={save}
      >
        {isFavorite ? "♥" : "♡"}
      </button>
      {error && <span className="track-action-error" role="alert">{error}</span>}
    </>
  );
}

export default function TrackRow({
  track,
  actions,
  showFavorite = true,
  rowProps,
}: {
  track: PublicTrack;
  actions?: ReactNode;
  showFavorite?: boolean;
  rowProps?: Omit<LiHTMLAttributes<HTMLLIElement>, "children" | "className">;
}) {
  const play = (): void => {
    void playerStore.play(track).catch((error: unknown) => {
      console.error("Track playback failed.", error);
    });
  };

  return (
    <li className="track-row" {...rowProps}>
      <button
        className="track-play"
        aria-label={`Reproducir ${track.title}`}
        onClick={play}
      >
        ▶
      </button>
      <div className="track-info">
        <strong>{track.title}</strong>
        <span>{track.artist.name}{track.album ? ` · ${track.album.title}` : ""}</span>
      </div>
      <span className="track-duration">{formatDuration(track.durationMs)}</span>
      <div className="track-actions">
        {showFavorite && <FavoriteAction track={track} />}
        <OfflineDownloadButton track={track} />
        {actions}
      </div>
    </li>
  );
}
