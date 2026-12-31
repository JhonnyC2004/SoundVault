import {
  useState,
  type LiHTMLAttributes,
  type ReactNode,
} from "react";

import type { PublicTrack } from "../schemas/track";
import { ApiRequestError } from "../services/api-client";
import { useAuthStore } from "../stores/authStore";
import { getFavoritesStore, useFavoritesStore } from "../stores/favoritesStore";
import { playerStore, usePlayerStore } from "../stores/playerStore";
import { showToast } from "../stores/toastStore";
import { deriveAmbientPalette } from "../utils/artwork-palette";
import ActionMenu, { type ActionMenuItem } from "./ActionMenu";
import AddToPlaylistSheet from "./AddToPlaylistSheet";
import {
  IconHeart,
  IconHeartFilled,
  IconListPlus,
  IconPause,
  IconPlay,
  IconPlus,
} from "./Icons";
import OfflineDownloadButton from "./OfflineDownloadButton";
import RouteLink from "./RouteLink";
import TrackCover from "./TrackCover";

function formatDuration(durationMs: number): string {
  const seconds = Math.floor(durationMs / 1000);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

function FavoriteAction({ track }: { track: PublicTrack }) {
  const auth = useAuthStore();
  const favorites = useFavoritesStore();
  const [error, setError] = useState<string | null>(null);
  const isFavorite = favorites.ids.has(track.id);
  const saving = favorites.pendingIds.has(track.id);

  const save = (): void => {
    setError(null);
    void getFavoritesStore().toggle(track.id).catch((requestError: unknown) => {
      if (!(requestError instanceof ApiRequestError && requestError.status === 401)) {
        setError(requestError instanceof ApiRequestError
          ? requestError.message
          : "No se pudo actualizar el favorito.");
      }
    });
  };

  if (auth.status !== "authenticated") {
    return null;
  }

  return (
    <>
      <button
        type="button"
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
  extraMenuItems,
  navigate,
  showFavorite = true,
  showAddToPlaylist = true,
  showDownload = true,
  showAddToQueue = false,
  rowProps,
}: {
  track: PublicTrack;
  actions?: ReactNode;
  extraMenuItems?: readonly ActionMenuItem[];
  navigate?: (path: string) => void;
  showFavorite?: boolean;
  showAddToPlaylist?: boolean;
  showDownload?: boolean;
  showAddToQueue?: boolean;
  rowProps?: Omit<LiHTMLAttributes<HTMLLIElement>, "children" | "className">;
}) {
  const auth = useAuthStore();
  const player = usePlayerStore();
  const [playlistSheetOpen, setPlaylistSheetOpen] = useState(false);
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
      showToast("No se pudo reproducir la pista.");
    });
  };

  const menuItems: ActionMenuItem[] = [];
  if (showAddToPlaylist && auth.status === "authenticated") {
    menuItems.push({
      id: "add-to-playlist",
      label: "Añadir a una playlist",
      icon: <IconListPlus size={16} />,
      onSelect: () => setPlaylistSheetOpen(true),
    });
  }
  if (showAddToQueue) {
    menuItems.push({
      id: "add-to-queue",
      label: "Añadir a la cola",
      icon: <IconPlus size={16} />,
      onSelect: () => {
        playerStore.addToQueue(track);
        showToast(`Añadida a la cola: ${track.title}`);
      },
    });
  }
  if (extraMenuItems && extraMenuItems.length > 0) {
    menuItems.push(...extraMenuItems);
  }

  return (
    <li className={isCurrent ? "track-row is-current" : "track-row"} {...rowProps}>
      <button
        type="button"
        className="track-play"
        aria-label={isPlayingCurrent ? `Pausar ${track.title}` : `Reproducir ${track.title}`}
        style={{
          background: `linear-gradient(135deg, ${palette.coverStart}, ${palette.coverEnd})`,
        }}
        onClick={playOrToggle}
      >
        {track.coverUrl ? (
          <>
            <TrackCover
              src={track.coverUrl}
              loading="lazy"
              fallback={isPlayingCurrent ? <IconPause size={16} /> : <IconPlay size={16} />}
            />
            <span className="track-play-overlay" aria-hidden="true">
              {isPlayingCurrent ? <IconPause size={16} /> : <IconPlay size={16} />}
            </span>
          </>
        ) : isPlayingCurrent ? (
          <IconPause size={16} />
        ) : (
          <IconPlay size={16} />
        )}
      </button>
      <div className="track-info">
        <button
          type="button"
          className="track-title-btn"
          onClick={playOrToggle}
        >
          <strong>{track.title}</strong>
        </button>
        <span className="track-meta-line">
          {navigate ? (
            <>
              <RouteLink
                href={`/artists/${track.artist.id}`}
                navigate={navigate}
                className="track-meta-link"
              >
                {track.artist.name}
              </RouteLink>
              {track.album && (
                <>
                  {" · "}
                  <RouteLink
                    href={`/albums/${track.album.id}`}
                    navigate={navigate}
                    className="track-meta-link"
                  >
                    {track.album.title}
                  </RouteLink>
                </>
              )}
            </>
          ) : (
            <>
              {track.artist.name}{track.album ? ` · ${track.album.title}` : ""}
            </>
          )}
        </span>
      </div>
      <span className="track-duration">{formatDuration(track.durationMs)}</span>
      <div className="track-actions">
        {showFavorite && <FavoriteAction track={track} />}
        {showDownload && <OfflineDownloadButton track={track} />}
        {actions}
        {menuItems.length > 0 && (
          <ActionMenu
            label={`Más acciones para ${track.title}`}
            items={menuItems}
          />
        )}
      </div>
      {playlistSheetOpen && (
        <AddToPlaylistSheet
          open={playlistSheetOpen}
          track={track}
          onClose={() => setPlaylistSheetOpen(false)}
        />
      )}
    </li>
  );
}
