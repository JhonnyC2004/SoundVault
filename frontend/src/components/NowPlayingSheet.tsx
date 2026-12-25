import { useEffect, useRef, useState, type CSSProperties } from "react";

import { playerStore, usePlayerStore } from "../stores/playerStore";
import { deriveAmbientPalette } from "../utils/artwork-palette";
import {
  IconChevronDown,
  IconChevronUp,
  IconDisc,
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

type SheetTab = "artwork" | "lyrics" | "queue";

const SLEEP_OPTIONS = [0, 5, 15, 30, 45, 60] as const;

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
}

export default function NowPlayingSheet({
  open,
  onClose,
  onNavigate,
  sleepRemainingSeconds,
  onSetSleepTimer,
  onOpenEqualizer,
  equalizerEnabled,
}: NowPlayingSheetProps) {
  const player = usePlayerStore();
  const [tab, setTab] = useState<SheetTab>("artwork");
  const [sleepMenuOpen, setSleepMenuOpen] = useState(false);
  const touchStartY = useRef<number | null>(null);
  const touchStartX = useRef<number | null>(null);

  useEffect(() => {
    if (!open) {
      setSleepMenuOpen(false);
      return;
    }
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === "Escape") {
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  if (!open) {
    return null;
  }

  const duration = player.duration || (player.track?.durationMs ?? 0) / 1000;
  const progressPercent = duration > 0 ? Math.min(100, (player.currentTime / duration) * 100) : 0;
  const seed = player.track?.album?.title ?? player.track?.artist.name ?? player.track?.title ?? "soundvault";
  const palette = deriveAmbientPalette(seed);
  const sheetStyle = {
    "--np-primary": palette.primary,
    "--np-secondary": palette.secondary,
    "--np-accent": palette.accent,
    "--np-cover-start": palette.coverStart,
    "--np-cover-end": palette.coverEnd,
  } as CSSProperties;

  const handleTouchStart = (event: React.TouchEvent<HTMLDivElement>): void => {
    touchStartY.current = event.touches[0]?.clientY ?? null;
    touchStartX.current = event.touches[0]?.clientX ?? null;
  };

  const handleTouchEnd = (event: React.TouchEvent<HTMLDivElement>): void => {
    const startY = touchStartY.current;
    const endY = event.changedTouches[0]?.clientY;
    const startX = touchStartX.current;
    const endX = event.changedTouches[0]?.clientX;
    touchStartY.current = null;
    touchStartX.current = null;

    if (startY !== null && endY !== undefined && endY - startY > 90) {
      onClose();
      return;
    }
    if (
      tab === "artwork"
      && startX !== null
      && endX !== undefined
      && startY !== null
      && endY !== undefined
      && Math.abs(endX - startX) > 72
      && Math.abs(endX - startX) > Math.abs(endY - startY) * 1.4
    ) {
      if (endX < startX) {
        playerStore.nextTrack();
      } else {
        playerStore.previousTrack();
      }
    }
  };

  const navigateFromSheet = (path: string): void => {
    onClose();
    onNavigate(path);
  };

  return (
    <div
      className="now-playing-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Reproductor a pantalla completa"
      style={sheetStyle}
    >
      <div className="now-playing-ambient" aria-hidden="true" />
      <div
        className="now-playing-sheet"
        onTouchStart={handleTouchStart}
        onTouchEnd={handleTouchEnd}
      >
        <div className="sheet-grab-bar" aria-hidden="true" />
        <header className="sheet-header">
          <button
            className="icon-button sheet-icon-btn"
            aria-label="Minimizar reproductor"
            onClick={onClose}
          >
            <IconChevronDown size={24} />
          </button>
          <div className="sheet-context">
            <span className="sheet-context-label">Reproduciendo</span>
            <strong>{player.track?.album?.title ?? "SoundVault"}</strong>
          </div>
          <div className="sheet-header-actions">
            <button
              className={equalizerEnabled ? "icon-button sheet-icon-btn active-control" : "icon-button sheet-icon-btn"}
              aria-label="Abrir ecualizador"
              onClick={onOpenEqualizer}
            >
              <IconSliders size={19} />
            </button>
            <div className="sheet-timer-wrap">
              <button
                className={sleepRemainingSeconds !== null ? "icon-button sheet-icon-btn active-control" : "icon-button sheet-icon-btn"}
                aria-label="Temporizador de apagado"
                aria-expanded={sleepMenuOpen}
                onClick={() => setSleepMenuOpen((prev) => !prev)}
              >
                <IconTimer size={20} />
              </button>
              {sleepRemainingSeconds !== null && (
                <span className="sheet-timer-badge" aria-live="polite">
                  {formatCountdown(sleepRemainingSeconds)}
                </span>
              )}
              {sleepMenuOpen && (
                <div className="sleep-menu" role="menu" aria-label="Opciones del temporizador">
                  <p className="sleep-menu-title">Apagar en…</p>
                  {SLEEP_OPTIONS.map((minutes) => (
                    <button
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

        <div className="sheet-body">
          {tab === "artwork" && (
            <div className="sheet-artwork-stage">
              <div className={player.isPlaying ? "sheet-artwork-card is-playing" : "sheet-artwork-card"}>
                <div className="sheet-artwork-glow" aria-hidden="true" />
                <div className="sheet-artwork-vinyl" aria-hidden="true">
                  <IconDisc size={86} />
                </div>
                {player.sourceKind === "offline" && (
                  <span className="sheet-offline-pill">Offline verificado</span>
                )}
              </div>
            </div>
          )}

          {tab === "lyrics" && (
            <div className="sheet-lyrics-stage" aria-live="polite">
              <div className="sheet-lyrics-placeholder">
                <IconLyrics size={36} />
                <h2>Letras sincronizadas</h2>
                <p>
                  Cuando esta pista tenga letras autorizadas (LRC o TTML), aparecerán aquí sincronizadas a 60 fps con desenfoque progresivo y ajuste de tiempo.
                </p>
                <span className="sheet-phase-chip">Fase 3 del plan</span>
              </div>
            </div>
          )}

          {tab === "queue" && (
            <div className="sheet-queue-stage">
              <h2>A continuación ({player.queue.length})</h2>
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
                        className="queue-track"
                        aria-current={entry.entryId === player.currentEntryId ? "true" : undefined}
                        onClick={() => {
                          void playerStore.playEntry(entry.entryId).catch((error: unknown) => {
                            console.error("Queue playback failed.", error);
                          });
                        }}
                      >
                        <strong>{entry.track.title}</strong>
                        <span>{entry.track.artist.name}</span>
                      </button>
                      <div className="queue-actions">
                        <button
                          className="icon-button"
                          aria-label={`Mover ${entry.track.title} arriba`}
                          disabled={index === 0}
                          onClick={() => playerStore.moveQueueEntry(entry.entryId, index - 1)}
                        >
                          <IconChevronUp size={16} />
                        </button>
                        <button
                          className="icon-button"
                          aria-label={`Mover ${entry.track.title} abajo`}
                          disabled={index === player.queue.length - 1}
                          onClick={() => playerStore.moveQueueEntry(entry.entryId, index + 1)}
                        >
                          <IconChevronDown size={16} />
                        </button>
                        <button
                          className="icon-button"
                          aria-label={`Quitar ${entry.track.title} de la cola`}
                          onClick={() => {
                            void playerStore.removeFromQueue(entry.entryId).catch((error: unknown) => {
                              console.error("Queue update failed.", error);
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
            </div>
          )}
        </div>

        <footer className="sheet-footer">
          <div className="sheet-track-meta">
            <h1 className="sheet-track-title">
              {player.track?.title ?? "Selecciona una pista"}
            </h1>
            {player.track ? (
              <button
                className="sheet-artist-link"
                onClick={() => navigateFromSheet(`/artists/${player.track!.artist.id}`)}
              >
                {player.track.artist.name}
                {player.track.album ? ` · ${player.track.album.title}` : ""}
              </button>
            ) : (
              <span className="sheet-artist-link">SoundVault</span>
            )}
          </div>

          <div className="sheet-progress">
            <input
              type="range"
              aria-label="Progreso de reproducción"
              min="0"
              max={Math.max(duration, 0.1)}
              step="0.1"
              value={Math.min(player.currentTime, duration)}
              style={{
                background: `linear-gradient(to right, var(--sv-text) ${progressPercent}%, rgb(255 255 255 / 22%) ${progressPercent}%)`,
              }}
              onChange={(event) => playerStore.seek(Number(event.currentTarget.value))}
            />
            <div className="sheet-progress-times">
              <span>{formatTime(player.currentTime)}</span>
              <span>{formatTime(duration)}</span>
            </div>
          </div>

          <div className="sheet-transport">
            <button
              className={player.shuffle ? "icon-button sheet-icon-btn active-control" : "icon-button sheet-icon-btn"}
              aria-label="Alternar reproducción aleatoria"
              aria-pressed={player.shuffle}
              onClick={() => playerStore.setShuffle(!player.shuffle)}
            >
              <IconShuffle size={20} />
            </button>
            <button
              className="icon-button sheet-icon-btn"
              aria-label="Pista anterior"
              onClick={() => playerStore.previousTrack()}
            >
              <IconPrev size={28} />
            </button>
            <button
              className="sheet-play-btn"
              aria-label={player.isPlaying ? "Pausar" : "Reproducir"}
              onClick={() => playerStore.togglePlayback()}
            >
              {player.isPlaying ? <IconPause size={30} /> : <IconPlay size={30} />}
            </button>
            <button
              className="icon-button sheet-icon-btn"
              aria-label="Pista siguiente"
              onClick={() => playerStore.nextTrack()}
            >
              <IconNext size={28} />
            </button>
            <button
              className={player.repeatMode !== "off" ? "icon-button sheet-icon-btn active-control" : "icon-button sheet-icon-btn"}
              aria-label={`Repetir: ${player.repeatMode}`}
              onClick={() => playerStore.cycleRepeatMode()}
            >
              {player.repeatMode === "one" ? <IconRepeatOne size={20} /> : <IconRepeat size={20} />}
            </button>
          </div>

          <div className="sheet-volume">
            <button
              className="icon-button sheet-icon-btn"
              aria-label={player.muted ? "Activar sonido" : "Silenciar"}
              onClick={() => playerStore.toggleMute()}
            >
              {player.muted || player.volume === 0 ? <IconVolumeMute size={18} /> : <IconVolume size={18} />}
            </button>
            <input
              type="range"
              aria-label="Volumen"
              min="0"
              max="1"
              step="0.05"
              value={player.muted ? 0 : player.volume}
              onChange={(event) => playerStore.setVolume(Number(event.currentTarget.value))}
            />
          </div>

          <div className="sheet-mode-tabs" role="tablist" aria-label="Modo del reproductor">
            <button
              role="tab"
              aria-selected={tab === "artwork"}
              className={tab === "artwork" ? "sheet-mode-tab active" : "sheet-mode-tab"}
              onClick={() => setTab("artwork")}
            >
              <IconDisc size={18} />
              <span>Portada</span>
            </button>
            <button
              role="tab"
              aria-selected={tab === "lyrics"}
              className={tab === "lyrics" ? "sheet-mode-tab active" : "sheet-mode-tab"}
              onClick={() => setTab("lyrics")}
            >
              <IconLyrics size={18} />
              <span>Letras</span>
            </button>
            <button
              role="tab"
              aria-selected={tab === "queue"}
              className={tab === "queue" ? "sheet-mode-tab active" : "sheet-mode-tab"}
              onClick={() => setTab("queue")}
            >
              <IconQueue size={18} />
              <span>Cola</span>
            </button>
          </div>
        </footer>
      </div>
    </div>
  );
}
