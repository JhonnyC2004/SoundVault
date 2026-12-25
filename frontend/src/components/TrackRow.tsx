import {
  useState,
  type LiHTMLAttributes,
  type ReactNode,
} from "react";

import type { PublicTrack } from "../schemas/track";
import { ApiRequestError } from "../services/api-client";
import { getAuthService } from "../services/auth-service";
import { getFavoriteService } from "../services/favorite-service";
import { useAuthStore } from "../stores/authStore";
import { playerStore, usePlayerStore } from "../stores/playerStore";
import { deriveAmbientPalette } from "../utils/artwork-palette";
import { IconHeart, IconHeartFilled, IconPause, IconPlay } from "./Icons";
import OfflineDownloadButton from "./OfflineDownloadButton";

function formatDuration(durationMs: number): string {
  const seconds = Math.floor(durationMs / 1000);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

function FavoriteAction({ track }: { track: PublicTrack }) {
  const auth = useAuthStore();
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
      if (requestError instanceof ApiRequestError && requestError.status === 401) {
        getAuthService().markUnauthenticated();
      } else {
        setError(requestError instanceof ApiRequestError
          ? requestError.message
          : "No se pudo actualizar el favorito.");
      }
    }).finally(() => setSaving(false));
  };

  if (auth.status !== "authenticated") {
    return null;
  }

  return (
    <>
      <button
        className={isFavorite ? "icon-button active-control" : "icon-button"}
        aria-label={isFavorite ? `Quitar ${track.title} de favoritos` : `Añadir ${track.title} a favoritos`}
        aria-pressed={isFavorite}
        disabled={saving}
        onClick={save}
      >
        {isFavorite ? <IconHeartFilled size={18} /> : <IconHeart size={18} />}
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
  const player = usePlayerStore();
  const isCurrent = player.track?.id === track.id;
  const isPlayingCurrent = isCurrent && player.isPlaying;
  const palette = deriveAmbientPalette(track.album?.title ?? track.artist.name ?? track.title);

  const playOrToggle = (): void => {
    if (isCurrent) {
      playerStore.togglePlayback();
      return;
    }
    void playerStore.play(track).catch((error: unknown) => {
      console.error("Track playback failed.", error);
    });
  };

  return (
    <li className={isCurrent ? "track-row is-current" : "track-row"} {...rowProps}>
      <button
        className="track-play"
        aria-label={isPlayingCurrent ? `Pausar ${track.title}` : `Reproducir ${track.title}`}
        style={{
          background: `linear-gradient(135deg, ${palette.coverStart}, ${palette.coverEnd})`,
        }}
        onClick={playOrToggle}
      >
        {isPlayingCurrent ? <IconPause size={16} /> : <IconPlay size={16} />}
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
