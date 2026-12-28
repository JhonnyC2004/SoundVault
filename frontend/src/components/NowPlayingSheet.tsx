import { useEffect, useRef, useState, type CSSProperties } from "react";
import { createPortal } from "react-dom";

import { getAudiusPlayer, type AudiusPlayerState } from "../audio/audius-player";
import { getLocalFilePlayer, type LocalPlayerState } from "../audio/local-file-player";
import type { ActivePlaybackSource } from "../audio/playback-coordinator";
import { useAccessibleDialog } from "../hooks/useAccessibleDialog";
import { getAudiusService } from "../services/audius-service";
import { useAuthStore } from "../stores/authStore";
import { getFavoritesStore, useFavoritesStore } from "../stores/favoritesStore";
import { playerStore, usePlayerStore } from "../stores/playerStore";
import { showToast } from "../stores/toastStore";
import { deriveAmbientPalette } from "../utils/artwork-palette";
import { formatPlaybackError, formatRepeatMode } from "../utils/labels";
import { handleTabListKeyDown } from "../utils/tablist";
import ConfirmDialog from "./ConfirmDialog";
import {
  IconChevronDown,
  IconChevronUp,
  IconDisc,
  IconDownload,
  IconHeart,
  IconHeartFilled,
  IconLyrics,
  IconNext,
  IconPause,
  IconPlay,
  IconPrev,
  IconQueue,
  IconRepeat,
  IconRepeatOne,
  IconShuffle,
  IconSliders,
  IconTimer,
  IconVolume,
  IconVolumeMute,
  IconX,
} from "./Icons";
import LyricsView from "./LyricsView";
import SyncedLyricsPanel from "./SyncedLyricsPanel";

type SheetTab = "artwork" | "lyrics" | "queue";
type RightPanelTab = "lyrics" | "queue";
const SHEET_TABS: readonly SheetTab[] = ["artwork", "lyrics", "queue"];
const RIGHT_TABS: readonly RightPanelTab[] = ["lyrics", "queue"];
const SLEEP_OPTIONS = [0, 5, 15, 30, 45, 60] as const;

function useIsDesktop(): boolean {
  const [isDesktop, setIsDesktop] = useState<boolean>(() => (
    typeof window !== "undefined" && typeof window.matchMedia === "function"
      ? window.matchMedia("(min-width: 960px)").matches
      : false
  ));

  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
      return undefined;
    }
    const query = window.matchMedia("(min-width: 960px)");
    const onChange = (event: MediaQueryListEvent): void => setIsDesktop(event.matches);
    setIsDesktop(query.matches);
    query.addEventListener("change", onChange);
    return () => query.removeEventListener("change", onChange);
  }, []);

  return isDesktop;
}

function formatTime(seconds: number): string {
  const safeSeconds = Math.max(0, Math.floor(seconds));
  return `${Math.floor(safeSeconds / 60)}:${String(safeSeconds % 60).padStart(2, "0")}`;
}

function formatCountdown(remainingSeconds: number): string {
  const safe = Math.max(0, Math.ceil(remainingSeconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${mins}:${String(secs).padStart(2, "0")}`;
}

export interface NowPlayingSheetProps {
  open: boolean;
  onClose: () => void;
  onNavigate: (path: string) => void;
  sleepRemainingSeconds: number | null;
  onSetSleepTimer: (minutes: number) => void;
  onOpenEqualizer: () => void;
  equalizerEnabled: boolean;
  activeSource: ActivePlaybackSource | null;
  clearedSource?: ActivePlaybackSource | null;
  onQueueCleared?: (source: ActivePlaybackSource) => void;
  audiusState: AudiusPlayerState;
  localState: LocalPlayerState;
}

export default function NowPlayingSheet({
  open,
  onClose,
  onNavigate,
  sleepRemainingSeconds,
  onSetSleepTimer,
  onOpenEqualizer,
  equalizerEnabled,
  activeSource,
  clearedSource = null,
  onQueueCleared,
  audiusState: audius,
  localState: local,
}: NowPlayingSheetProps) {
  const player = usePlayerStore();
  const auth = useAuthStore();
  const favorites = useFavoritesStore();
  const audiusPlayer = getAudiusPlayer();
  const localPlayer = getLocalFilePlayer();
  const isDesktop = useIsDesktop();
  const [tab, setTab] = useState<SheetTab>("artwork");
  const [rightTab, setRightTab] = useState<RightPanelTab>("lyrics");
  const [sleepMenuOpen, setSleepMenuOpen] = useState(false);
  const [confirmClearOpen, setConfirmClearOpen] = useState(false);
  const touchStartY = useRef<number | null>(null);
  const touchStartX = useRef<number | null>(null);
  const touchAllowDismiss = useRef(false);
  const timerWrapRef = useRef<HTMLDivElement | null>(null);
  const timerMenuRef = useRef<HTMLDivElement | null>(null);

  const dialogRef = useAccessibleDialog({
    open,
    onClose,
    onEscapeIntercept: () => {
      if (sleepMenuOpen) {
        setSleepMenuOpen(false);
        return true;
      }
      return false;
    },
  });

  useEffect(() => {
    if (!open) {
      setSleepMenuOpen(false);
    }
  }, [open]);

  useEffect(() => {
    if (!sleepMenuOpen) {
      return undefined;
    }
    const handlePointerDown = (event: MouseEvent): void => {
      if (timerWrapRef.current && !timerWrapRef.current.contains(event.target as Node)) {
        setSleepMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", handlePointerDown);
    const firstOption = timerMenuRef.current?.querySelector<HTMLButtonElement>("[role='menuitem']");
    firstOption?.focus();
    return () => document.removeEventListener("mousedown", handlePointerDown);
  }, [sleepMenuOpen]);

  if (!open) {
    return null;
  }

  const resolvedSource: ActivePlaybackSource | "none" = activeSource === "audius" && audius.track
    ? "audius"
    : activeSource === "local" && local.track
      ? "local"
      : activeSource === "catalog" && player.track
        ? "catalog"
        : clearedSource !== null
          ? clearedSource
          : player.track
            ? "catalog"
            : audius.track
              ? "audius"
              : local.track
                ? "local"
                : "none";

  const isAudius = resolvedSource === "audius" && audius.track !== null;
  const isLocal = resolvedSource === "local" && local.track !== null;
  const isCatalog = resolvedSource === "catalog" && player.track !== null;
  const hasActiveTrack = isAudius || isLocal || isCatalog;
  const queueSource = resolvedSource;

  const currentQueueLength = queueSource === "audius"
    ? audius.queue.length
    : queueSource === "local"
      ? local.tracks.length
      : player.queue.length;

  const executeClearQueue = (): void => {
    setConfirmClearOpen(false);
    if (queueSource === "audius") {
      audiusPlayer.clearQueue();
      onQueueCleared?.("audius");
      showToast("Cola de Audius vaciada.");
    } else if (queueSource === "local") {
      localPlayer.clearQueue();
      onQueueCleared?.("local");
      showToast("Lista local vaciada.");
    } else {
      playerStore.clearQueue();
      onQueueCleared?.("catalog");
      showToast("Cola vaciada.");
    }
    onClose();
  };

  const requestClearQueue = (): void => {
    if (currentQueueLength >= 2) {
      setConfirmClearOpen(true);
    } else {
      executeClearQueue();
    }
  };

  const handleRetryPlayback = (): void => {
    if (isAudius && audius.track) {
      audiusPlayer.togglePlayback();
    } else if (isLocal && local.track) {
      localPlayer.togglePlayback();
    } else if (isCatalog && player.track) {
      void playerStore.play(player.track).catch(() => undefined);
    }
  };

  const title = isAudius
    ? audius.track!.title
    : isLocal
      ? local.track!.title
      : (player.track?.title ?? "Selecciona una pista");
  const subtitle = isAudius
    ? audius.track!.artist
    : isLocal
      ? `${local.track!.artist}${local.track!.album ? ` · ${local.track!.album}` : ""}`
      : player.track
        ? `${player.track.artist.name}${player.track.album ? ` · ${player.track.album.title}` : ""}`
        : "SoundVault";
  const contextTitle = isAudius
    ? (audius.track!.genre ?? "Audius")
    : isLocal
      ? (local.track!.album ?? "Música local")
      : (player.track?.album?.title ?? "SoundVault");
  const coverUrl = isAudius
    ? audius.track!.artworkUrl
    : isLocal
      ? (local.track!.coverUrl ?? null)
      : (player.track?.coverUrl ?? null);
  const isPlaying = isAudius ? audius.isPlaying : isLocal ? local.isPlaying : player.isPlaying;
  const isLoading = isAudius ? audius.isLoading : isCatalog ? player.isLoading : false;
  const currentTime = isAudius ? audius.currentTime : isLocal ? local.currentTime : player.currentTime;
  const duration = isAudius
    ? (audius.duration || audius.track!.durationSeconds)
    : isLocal
      ? local.duration
      : (player.duration || (player.track?.durationMs ?? 0) / 1000);
  const volume = isAudius ? audius.volume : isLocal ? local.volume : player.volume;
  const muted = isAudius ? audius.muted : isLocal ? local.muted : player.muted;
  const error = isAudius ? audius.error : isLocal ? local.error : player.error;
  const progressPercent = duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0;

  const seed = isAudius
    ? (audius.track!.artist || audius.track!.title)
    : isLocal
      ? (local.track!.album ?? local.track!.artist ?? local.track!.title)
      : (player.track?.album?.title ?? player.track?.artist.name ?? player.track?.title ?? "soundvault");
  const palette = deriveAmbientPalette(seed);
  const sheetStyle = {
    "--np-primary": palette.primary,
    "--np-secondary": palette.secondary,
    "--np-accent": palette.accent,
    "--np-cover-start": palette.coverStart,
    "--np-cover-end": palette.coverEnd,
  } as CSSProperties;

  const handleTogglePlay = (): void => {
    if (isAudius) {
      audiusPlayer.togglePlayback();
    } else if (isLocal) {
      localPlayer.togglePlayback();
    } else {
      playerStore.togglePlayback();
    }
  };

  const handlePrev = (): void => {
    if (isAudius) {
      audiusPlayer.previousTrack();
    } else if (isLocal) {
      localPlayer.previousTrack();
    } else {
      playerStore.previousTrack();
    }
  };

  const handleNext = (): void => {
    if (isAudius) {
      audiusPlayer.nextTrack();
    } else if (isLocal) {
      localPlayer.nextTrack();
    } else {
      playerStore.nextTrack();
    }
  };

  const handleSeek = (value: number): void => {
    if (isAudius) {
      audiusPlayer.seek(value);
    } else if (isLocal) {
      localPlayer.seek(value);
    } else {
      playerStore.seek(value);
    }
  };

  const handleVolume = (value: number): void => {
    if (isAudius) {
      audiusPlayer.setVolume(value);
    } else if (isLocal) {
      localPlayer.setVolume(value);
    } else {
      playerStore.setVolume(value);
    }
  };

  const handleMute = (): void => {
    if (isAudius) {
      audiusPlayer.toggleMute();
    } else if (isLocal) {
      localPlayer.toggleMute();
    } else {
      playerStore.toggleMute();
    }
  };

  const handleSleepMenuKeyDown = (event: React.KeyboardEvent<HTMLDivElement>): void => {
    const items = Array.from(
      event.currentTarget.querySelectorAll<HTMLButtonElement>("[role='menuitem']"),
    );
    if (items.length === 0) {
      return;
    }
    const currentIndex = items.indexOf(document.activeElement as HTMLButtonElement);
    if (event.key === "ArrowDown") {
      event.preventDefault();
      items[(currentIndex + 1) % items.length]?.focus();
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      items[(currentIndex - 1 + items.length) % items.length]?.focus();
    } else if (event.key === "Home") {
      event.preventDefault();
      items[0]?.focus();
    } else if (event.key === "End") {
      event.preventDefault();
      items[items.length - 1]?.focus();
    }
  };

  const handleTouchStart = (event: React.TouchEvent<HTMLDivElement>): void => {
    const target = event.target as HTMLElement | null;
    if (target?.closest("input, button, a, select, textarea")) {
      touchStartY.current = null;
      touchStartX.current = null;
      touchAllowDismiss.current = false;
      return;
    }
    touchStartY.current = event.touches[0]?.clientY ?? null;
    touchStartX.current = event.touches[0]?.clientX ?? null;
    const onHeader = Boolean(target?.closest(".sheet-grab-bar, .sheet-header"));
    const scrollable = target?.closest<HTMLElement>(".lyrics-scroll, .local-lyrics-card, .sheet-queue-list, .sheet-body");
    touchAllowDismiss.current = tab === "artwork" || onHeader || !scrollable || scrollable.scrollTop <= 0;
  };

  const handleTouchEnd = (event: React.TouchEvent<HTMLDivElement>): void => {
    const startY = touchStartY.current;
    const endY = event.changedTouches[0]?.clientY;
    const startX = touchStartX.current;
    const endX = event.changedTouches[0]?.clientX;
    const allowDismiss = touchAllowDismiss.current;
    touchStartY.current = null;
    touchStartX.current = null;
    touchAllowDismiss.current = false;

    if (allowDismiss && startY !== null && endY !== undefined && endY - startY > 90) {
      onClose();
      return;
    }
    if (
      !isDesktop
      && tab === "artwork"
      && startX !== null
      && endX !== undefined
      && startY !== null
      && endY !== undefined
      && Math.abs(endX - startX) > 72
      && Math.abs(endX - startX) > Math.abs(endY - startY) * 1.4
    ) {
      if (endX < startX) {
        handleNext();
      } else {
        handlePrev();
      }
    }
  };

  const navigateFromSheet = (path: string): void => {
    onClose();
    onNavigate(path);
  };

  const tabId = (value: SheetTab): string => `sheet-tab-${value}`;
  const panelId = (value: SheetTab): string => `sheet-panel-${value}`;
  const showArtwork = isDesktop || tab === "artwork";
  const showLyrics = isDesktop ? rightTab === "lyrics" : tab === "lyrics";
  const showQueue = isDesktop ? rightTab === "queue" : tab === "queue";

  const artworkNode = (
    <div
      id={panelId("artwork")}
      role={isDesktop ? undefined : "tabpanel"}
      aria-labelledby={isDesktop ? undefined : tabId("artwork")}
      className="sheet-artwork-stage"
    >
      <div className={isPlaying ? "sheet-artwork-card is-playing" : "sheet-artwork-card"}>
        <div className="sheet-artwork-glow" aria-hidden="true" />
        {coverUrl ? (
          <img
            className="sheet-artwork-image"
            src={coverUrl}
            alt={`Portada de ${title}`}
          />
        ) : (
          <div className="sheet-artwork-vinyl" aria-hidden="true">
            <IconDisc size={86} />
          </div>
        )}
        {isCatalog && player.sourceKind === "offline" && (
          <span className="sheet-offline-pill">Offline verificado</span>
        )}
        {isLocal && (
          <span className="sheet-offline-pill">Archivo local</span>
        )}
      </div>
    </div>
  );

  const lyricsNode = (
    <div
      id={panelId("lyrics")}
      role="tabpanel"
      aria-labelledby={tabId("lyrics")}
      className="sheet-lyrics-stage"
    >
      {isAudius ? (
        <div className="lyrics-empty">
          <IconLyrics size={32} />
          <h3>Letras no disponibles para Audius</h3>
          <p>
            Las letras sincronizadas están disponibles para pistas del catálogo y archivos locales con <code>.lrc</code>.
          </p>
        </div>
      ) : isLocal && local.track?.lyricsContent ? (
        <SyncedLyricsPanel
          content={local.track.lyricsContent}
          format={local.track.lyricsFormat ?? "PLAIN"}
          currentTime={local.currentTime}
          onSeek={(sec) => localPlayer.seek(sec)}
          ariaLabel="Letras sincronizadas del archivo local"
        />
      ) : isLocal ? (
        <div className="lyrics-empty">
          <IconLyrics size={32} />
          <h3>Sin letras para este archivo</h3>
          <p>Puedes adjuntar un archivo .lrc desde Música local.</p>
          <button
            type="button"
            className="button button-secondary"
            onClick={() => navigateFromSheet("/local")}
          >
            Ir a Música local
          </button>
        </div>
      ) : (
        <LyricsView track={player.track} />
      )}
    </div>
  );

  const queueNode = (
    <div
      id={panelId("queue")}
      role="tabpanel"
      aria-labelledby={tabId("queue")}
      className="sheet-queue-stage"
    >
      {queueSource === "audius" ? (
        <>
          <div className="queue-panel-header">
            <h2>A continuación ({audius.queue.length})</h2>
            {audius.queue.length > 0 && (
              <button
                type="button"
                className="button button-ghost button-sm"
                onClick={requestClearQueue}
              >
                Vaciar cola
              </button>
            )}
          </div>
          {audius.queue.length === 0 ? (
            <p className="sheet-empty">La cola está vacía.</p>
          ) : (
            <ol className="queue-list sheet-queue-list">
              {audius.queue.map((item, index) => (
                <li
                  className={index === audius.currentIndex ? "queue-entry current" : "queue-entry"}
                  key={item.id}
                >
                  <button
                    type="button"
                    className="queue-track"
                    aria-current={index === audius.currentIndex ? "true" : undefined}
                    onClick={() => audiusPlayer.playFromQueue(audius.queue, index)}
                  >
                    <strong>{item.title}</strong>
                    <span>{item.artist}</span>
                  </button>
                  <div className="queue-actions">
                    {item.isDownloadable && (
                      <a
                        className="icon-button"
                        href={getAudiusService().downloadUrl(item.id)}
                        download
                        aria-label={`Guardar archivo MP3 de ${item.title}`}
                      >
                        <IconDownload size={16} />
                      </a>
                    )}
                    <button
                      type="button"
                      className="icon-button"
                      aria-label={`Mover ${item.title} arriba`}
                      disabled={index === 0}
                      onClick={() => audiusPlayer.moveQueueEntry(index, index - 1)}
                    >
                      <IconChevronUp size={16} />
                    </button>
                    <button
                      type="button"
                      className="icon-button"
                      aria-label={`Mover ${item.title} abajo`}
                      disabled={index === audius.queue.length - 1}
                      onClick={() => audiusPlayer.moveQueueEntry(index, index + 1)}
                    >
                      <IconChevronDown size={16} />
                    </button>
                    <button
                      type="button"
                      className="icon-button"
                      aria-label={`Quitar ${item.title} de la cola`}
                      onClick={() => {
                        audiusPlayer.removeFromQueue(item.id);
                        showToast(`Quitada de la cola: ${item.title}`, {
                          action: {
                            label: "Deshacer",
                            onAction: () => {
                              audiusPlayer.addToQueue(item);
                              showToast(`Restaurada en la cola: ${item.title}`);
                            },
                          },
                        });
                      }}
                    >
                      <IconX size={16} />
                    </button>
                  </div>
                </li>
              ))}
            </ol>
          )}
        </>
      ) : queueSource === "local" ? (
        <>
          <div className="queue-panel-header">
            <h2>Lista local ({local.tracks.length})</h2>
            {local.tracks.length > 0 && (
              <button
                type="button"
                className="button button-ghost button-sm"
                onClick={requestClearQueue}
              >
                Vaciar cola
              </button>
            )}
          </div>
          {local.tracks.length === 0 ? (
            <p className="sheet-empty">La lista local está vacía.</p>
          ) : (
            <ol className="queue-list sheet-queue-list">
              {local.tracks.map((item, index) => (
                <li
                  className={item.id === local.activeTrackId ? "queue-entry current" : "queue-entry"}
                  key={item.id}
                >
                  <button
                    type="button"
                    className="queue-track"
                    aria-current={item.id === local.activeTrackId ? "true" : undefined}
                    onClick={() => localPlayer.playTrack(item)}
                  >
                    <strong>{item.title}</strong>
                    <span>{item.artist}</span>
                  </button>
                  <div className="queue-actions">
                    <button
                      type="button"
                      className="icon-button"
                      aria-label={`Mover ${item.title} arriba`}
                      disabled={index === 0}
                      onClick={() => localPlayer.moveTrack(index, index - 1)}
                    >
                      <IconChevronUp size={16} />
                    </button>
                    <button
                      type="button"
                      className="icon-button"
                      aria-label={`Mover ${item.title} abajo`}
                      disabled={index === local.tracks.length - 1}
                      onClick={() => localPlayer.moveTrack(index, index + 1)}
                    >
                      <IconChevronDown size={16} />
                    </button>
                    <button
                      type="button"
                      className="icon-button"
                      aria-label={`Quitar ${item.title} de la lista`}
                      onClick={() => {
                        localPlayer.removeTrack(item.id);
                        showToast(`Quitada de la lista local: ${item.title}`);
                      }}
                    >
                      <IconX size={16} />
                    </button>
                  </div>
                </li>
              ))}
            </ol>
          )}
        </>
      ) : (
        <>
          <div className="queue-panel-header">
            <h2>A continuación ({player.queue.length})</h2>
            {player.queue.length > 0 && (
              <button
                type="button"
                className="button button-ghost button-sm"
                onClick={requestClearQueue}
              >
                Vaciar cola
              </button>
            )}
          </div>
          {player.queue.length === 0 ? (
            <p className="sheet-empty">La cola está vacía.</p>
          ) : (
            <ol className="queue-list sheet-queue-list">
              {player.queue.map((entry, index) => (
                <li
                  className={entry.entryId === player.currentEntryId ? "queue-entry current" : "queue-entry"}
                  key={entry.entryId}
                >
                  <button
                    type="button"
                    className="queue-track"
                    aria-current={entry.entryId === player.currentEntryId ? "true" : undefined}
                    onClick={() => {
                      void playerStore.playEntry(entry.entryId).catch((error: unknown) => {
                        console.error("Queue playback failed.", error);
                        showToast("No se pudo reproducir la pista de la cola.");
                      });
                    }}
                  >
                    <strong>{entry.track.title}</strong>
                    <span>{entry.track.artist.name}</span>
                  </button>
                  <div className="queue-actions">
                    <button
                      type="button"
                      className="icon-button"
                      aria-label={`Mover ${entry.track.title} arriba`}
                      disabled={index === 0}
                      onClick={() => playerStore.moveQueueEntry(entry.entryId, index - 1)}
                    >
                      <IconChevronUp size={16} />
                    </button>
                    <button
                      type="button"
                      className="icon-button"
                      aria-label={`Mover ${entry.track.title} abajo`}
                      disabled={index === player.queue.length - 1}
                      onClick={() => playerStore.moveQueueEntry(entry.entryId, index + 1)}
                    >
                      <IconChevronDown size={16} />
                    </button>
                    <button
                      type="button"
                      className="icon-button"
                      aria-label={`Quitar ${entry.track.title} de la cola`}
                      onClick={() => {
                        const removedTrack = entry.track;
                        void playerStore.removeFromQueue(entry.entryId).then(() => {
                          showToast(`Quitada de la cola: ${removedTrack.title}`, {
                            action: {
                              label: "Deshacer",
                              onAction: () => {
                                playerStore.addToQueue(removedTrack);
                                showToast(`Restaurada en la cola: ${removedTrack.title}`);
                              },
                            },
                          });
                        }).catch((error: unknown) => {
                          console.error("Queue update failed.", error);
                          showToast("No se pudo actualizar la cola.");
                        });
                      }}
                    >
                      <IconX size={16} />
                    </button>
                  </div>
                </li>
              ))}
            </ol>
          )}
        </>
      )}
    </div>
  );

  const controlsFooter = (
    <footer className="sheet-footer">
      <div className="sheet-track-meta-row">
        <div className="sheet-track-meta">
          <h2 id="now-playing-title" className="sheet-track-title">{title}</h2>
          {isCatalog && player.track ? (
            <button
              type="button"
              className="sheet-artist-link"
              onClick={() => navigateFromSheet(`/artists/${player.track!.artist.id}`)}
            >
              {subtitle}
            </button>
          ) : (
            <span className="sheet-artist-link">{subtitle}</span>
          )}
        </div>
        {isCatalog && player.track && auth.status === "authenticated" && (() => {
          const trackId = player.track!.id;
          const isFav = favorites.ids.has(trackId);
          return (
            <button
              type="button"
              className={isFav ? "icon-button sheet-icon-btn active-control" : "icon-button sheet-icon-btn"}
              aria-label={isFav ? "Quitar de favoritos" : "Añadir a favoritos"}
              aria-pressed={isFav}
              disabled={favorites.pendingIds.has(trackId)}
              onClick={() => void getFavoritesStore().toggle(trackId).catch(() => {
                showToast("No se pudo actualizar favoritos.");
              })}
            >
              {isFav ? <IconHeartFilled size={20} /> : <IconHeart size={20} />}
            </button>
          );
        })()}
        {isAudius && audius.track!.isDownloadable && (
          <a
            className="button button-secondary audius-dl-btn"
            href={getAudiusService().downloadUrl(audius.track!.id)}
            download
            aria-label={`Guardar archivo MP3 de ${title}`}
          >
            <IconDownload size={16} />
            <span>Guardar MP3</span>
          </a>
        )}
      </div>

      <div className="sheet-progress">
        <input
          type="range"
          aria-label="Progreso de reproducción"
          disabled={!hasActiveTrack}
          min="0"
          max={Math.max(duration, 0.1)}
          step="0.1"
          value={Math.min(currentTime, duration)}
          style={{
            background: `linear-gradient(to right, var(--sv-text) ${progressPercent}%, rgb(242 238 232 / 22%) ${progressPercent}%)`,
          }}
          onChange={(event) => handleSeek(Number(event.currentTarget.value))}
        />
        <div className="sheet-progress-times">
          <span>{formatTime(currentTime)}</span>
          <span>{formatTime(duration)}</span>
        </div>
        {error && (
          <div className="player-error player-error-row" role="alert">
            <span>{formatPlaybackError(error)}</span>
            <button
              type="button"
              className="player-error-retry"
              onClick={handleRetryPlayback}
            >
              Reintentar
            </button>
          </div>
        )}
      </div>

      <div className="sheet-transport">
        <button
          type="button"
          className={isCatalog && player.shuffle ? "icon-button sheet-icon-btn active-control" : "icon-button sheet-icon-btn"}
          aria-label="Alternar reproducción aleatoria"
          aria-pressed={isCatalog && player.shuffle}
          title={isCatalog ? "Reproducción aleatoria" : "Disponible solo en el catálogo de SoundVault"}
          disabled={!isCatalog}
          onClick={() => playerStore.setShuffle(!player.shuffle)}
        >
          <IconShuffle size={20} />
        </button>
        <button
          type="button"
          className="icon-button sheet-icon-btn"
          aria-label="Pista anterior"
          disabled={!hasActiveTrack}
          onClick={handlePrev}
        >
          <IconPrev size={28} />
        </button>
        <button
          type="button"
          className="sheet-play-btn"
          aria-label={isLoading ? "Cargando pista" : isPlaying ? "Pausar" : "Reproducir"}
          aria-busy={isLoading || undefined}
          disabled={!hasActiveTrack}
          onClick={handleTogglePlay}
        >
          {isPlaying ? <IconPause size={30} /> : <IconPlay size={30} />}
        </button>
        <button
          type="button"
          className="icon-button sheet-icon-btn"
          aria-label="Pista siguiente"
          disabled={!hasActiveTrack}
          onClick={handleNext}
        >
          <IconNext size={28} />
        </button>
        <button
          type="button"
          className={isCatalog && player.repeatMode !== "off" ? "icon-button sheet-icon-btn active-control" : "icon-button sheet-icon-btn"}
          aria-label={`Repetir: ${formatRepeatMode(player.repeatMode)}`}
          title={isCatalog
            ? `Repetir: ${formatRepeatMode(player.repeatMode)}`
            : "Disponible solo en el catálogo de SoundVault"}
          disabled={!isCatalog}
          onClick={() => playerStore.cycleRepeatMode()}
        >
          {player.repeatMode === "one" ? <IconRepeatOne size={20} /> : <IconRepeat size={20} />}
        </button>
      </div>

      <div className="sheet-volume">
        <button
          type="button"
          className="icon-button sheet-icon-btn"
          aria-label={muted ? "Activar sonido" : "Silenciar"}
          onClick={handleMute}
        >
          {muted || volume === 0 ? <IconVolumeMute size={18} /> : <IconVolume size={18} />}
        </button>
        <input
          type="range"
          aria-label="Volumen"
          min="0"
          max="1"
          step="0.05"
          value={muted ? 0 : volume}
          onChange={(event) => handleVolume(Number(event.currentTarget.value))}
        />
      </div>

      {!isDesktop && (
        <div
          className="sheet-mode-tabs"
          role="tablist"
          aria-label="Modo del reproductor"
          onKeyDown={(event) => handleTabListKeyDown(event, SHEET_TABS, tab, setTab)}
        >
          <button
            type="button"
            id={tabId("artwork")}
            role="tab"
            aria-selected={tab === "artwork"}
            aria-controls={panelId("artwork")}
            tabIndex={tab === "artwork" ? 0 : -1}
            className={tab === "artwork" ? "sheet-mode-tab active" : "sheet-mode-tab"}
            onClick={() => setTab("artwork")}
          >
            <IconDisc size={18} />
            <span>Portada</span>
          </button>
          <button
            type="button"
            id={tabId("lyrics")}
            role="tab"
            aria-selected={tab === "lyrics"}
            aria-controls={panelId("lyrics")}
            tabIndex={tab === "lyrics" ? 0 : -1}
            className={tab === "lyrics" ? "sheet-mode-tab active" : "sheet-mode-tab"}
            onClick={() => setTab("lyrics")}
          >
            <IconLyrics size={18} />
            <span>Letras</span>
          </button>
          <button
            type="button"
            id={tabId("queue")}
            role="tab"
            aria-selected={tab === "queue"}
            aria-controls={panelId("queue")}
            tabIndex={tab === "queue" ? 0 : -1}
            className={tab === "queue" ? "sheet-mode-tab active" : "sheet-mode-tab"}
            onClick={() => setTab("queue")}
          >
            <IconQueue size={18} />
            <span>Cola</span>
          </button>
        </div>
      )}
    </footer>
  );

  return createPortal(
    <div
      className="now-playing-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="now-playing-title"
      style={sheetStyle}
    >
      <div className="now-playing-ambient" aria-hidden="true" />
      <div
        ref={dialogRef}
        tabIndex={-1}
        className="now-playing-sheet"
        onTouchStart={handleTouchStart}
        onTouchEnd={handleTouchEnd}
      >
        <div className="sheet-grab-bar" aria-hidden="true" />
        <header className="sheet-header">
          <button
            type="button"
            className="icon-button sheet-icon-btn"
            aria-label="Minimizar reproductor"
            onClick={onClose}
          >
            <IconChevronDown size={24} />
          </button>
          <div className="sheet-context">
            <span className="sheet-context-label">{isLoading ? "Cargando…" : "Reproduciendo"}</span>
            <strong>{contextTitle}</strong>
          </div>
          <div className="sheet-header-actions">
            <button
              type="button"
              className={equalizerEnabled ? "icon-button sheet-icon-btn active-control" : "icon-button sheet-icon-btn"}
              aria-label="Abrir ecualizador y transiciones"
              title="Ecualizador y transiciones"
              onClick={onOpenEqualizer}
            >
              <IconSliders size={19} />
            </button>
            <div className="sheet-timer-wrap" ref={timerWrapRef}>
              <button
                type="button"
                className={sleepRemainingSeconds !== null ? "icon-button sheet-icon-btn active-control" : "icon-button sheet-icon-btn"}
                aria-label={sleepRemainingSeconds !== null
                  ? `Temporizador de apagado (${Math.ceil(sleepRemainingSeconds / 60)} min restantes)`
                  : "Temporizador de apagado"}
                aria-expanded={sleepMenuOpen}
                aria-haspopup="menu"
                onClick={() => setSleepMenuOpen((prev) => !prev)}
              >
                <IconTimer size={20} />
              </button>
              {sleepRemainingSeconds !== null && (
                <span className="sheet-timer-badge" aria-hidden="true">
                  {formatCountdown(sleepRemainingSeconds)}
                </span>
              )}
              {sleepMenuOpen && (
                <div
                  ref={timerMenuRef}
                  className="sleep-menu"
                  role="menu"
                  aria-label="Opciones del temporizador"
                  onKeyDown={handleSleepMenuKeyDown}
                >
                  <p className="sleep-menu-title">Apagar en…</p>
                  {SLEEP_OPTIONS.map((minutes) => (
                    <button
                      type="button"
                      key={minutes}
                      role="menuitem"
                      className="sleep-menu-option"
                      onClick={() => {
                        onSetSleepTimer(minutes);
                        setSleepMenuOpen(false);
                      }}
                    >
                      {minutes === 0 ? "Desactivado" : `${minutes} minutos`}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        </header>

        {isDesktop ? (
          <div className="sheet-desktop-split">
            <div className="sheet-desktop-left">
              {showArtwork && artworkNode}
              {controlsFooter}
            </div>
            <div className="sheet-desktop-right">
              <div
                className="sheet-mode-tabs"
                role="tablist"
                aria-label="Panel derecho del reproductor"
                onKeyDown={(event) => handleTabListKeyDown(event, RIGHT_TABS, rightTab, setRightTab)}
              >
                <button
                  type="button"
                  id={tabId("lyrics")}
                  role="tab"
                  aria-selected={rightTab === "lyrics"}
                  aria-controls={panelId("lyrics")}
                  tabIndex={rightTab === "lyrics" ? 0 : -1}
                  className={rightTab === "lyrics" ? "sheet-mode-tab active" : "sheet-mode-tab"}
                  onClick={() => setRightTab("lyrics")}
                >
                  <IconLyrics size={18} />
                  <span>Letras</span>
                </button>
                <button
                  type="button"
                  id={tabId("queue")}
                  role="tab"
                  aria-selected={rightTab === "queue"}
                  aria-controls={panelId("queue")}
                  tabIndex={rightTab === "queue" ? 0 : -1}
                  className={rightTab === "queue" ? "sheet-mode-tab active" : "sheet-mode-tab"}
                  onClick={() => setRightTab("queue")}
                >
                  <IconQueue size={18} />
                  <span>Cola</span>
                </button>
              </div>
              {showLyrics && lyricsNode}
              {showQueue && queueNode}
            </div>
          </div>
        ) : (
          <>
            <div className="sheet-body">
              {showArtwork && artworkNode}
              {showLyrics && lyricsNode}
              {showQueue && queueNode}
            </div>
            {controlsFooter}
          </>
        )}
      </div>
      <ConfirmDialog
        open={confirmClearOpen}
        title="¿Vaciar la cola?"
        message={`Se quitarán las ${currentQueueLength} pistas de la cola actual y se detendrá la reproducción.`}
        confirmLabel="Vaciar cola"
        danger
        onConfirm={executeClearQueue}
        onCancel={() => setConfirmClearOpen(false)}
      />
    </div>,
    document.body,
  );
}
