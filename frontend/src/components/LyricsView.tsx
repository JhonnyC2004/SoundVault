import { useEffect, useMemo, useRef, useState } from "react";

import type { TrackLyrics, TranslateLanguage } from "../schemas/lyrics";
import type { PublicTrack } from "../schemas/track";
import {
  computeWordProgress,
  findActiveLyricIndex,
  parseLyrics,
} from "../services/lyrics-parser";
import {
  getLyricsService,
  loadLocalLyricsOffset,
  saveLocalLyricsOffset,
} from "../services/lyrics-service";
import { useAuthStore } from "../stores/authStore";
import { playerStore, usePlayerStore } from "../stores/playerStore";
import { formatLyricsSource } from "../utils/labels";
import { IconEdit, IconLyrics, IconShare } from "./Icons";
import LyricsEditorSheet from "./LyricsEditorSheet";
import LyricsShareSheet from "./LyricsShareSheet";

function formatOffsetLabel(offsetMs: number): string {
  const seconds = (offsetMs / 1000).toFixed(1);
  return offsetMs > 0 ? `+${seconds}s` : `${seconds}s`;
}

function LyricsViewContent({
  track,
  compact = false,
}: {
  track: PublicTrack;
  compact?: boolean;
}) {
  const player = usePlayerStore();
  const auth = useAuthStore();
  const [lyrics, setLyrics] = useState<TrackLyrics | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [loadRetryKey, setLoadRetryKey] = useState(0);
  const [localOffsetMs, setLocalOffsetMs] = useState<number>(() => loadLocalLyricsOffset(track.id));
  const [activeIndex, setActiveIndex] = useState(-1);
  const [autoScrollPaused, setAutoScrollPaused] = useState(false);
  const [editorOpen, setEditorOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [translateLang, setTranslateLang] = useState<TranslateLanguage | "">("");
  const [translatedLines, setTranslatedLines] = useState<string[] | null>(null);
  const [translating, setTranslating] = useState(false);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const lineRefs = useRef(new Map<number, HTMLElement>());
  const wordRefs = useRef(new Map<string, HTMLSpanElement>());
  const clockRef = useRef({ baseTimeSec: 0, baseWallMs: 0, isPlaying: false });
  const manualScrollTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const programmaticScroll = useRef(false);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    void getLyricsService().getForTrack(track.id, controller.signal).then((result) => {
      if (!controller.signal.aborted) {
        setLyrics(result);
        setError(null);
        setLoading(false);
      }
    }).catch(() => {
      if (!controller.signal.aborted) {
        setError("No se pudieron cargar las letras en este momento.");
        setLoading(false);
      }
    });
    return () => controller.abort();
  }, [track.id, loadRetryKey]);

  // Keep smooth interpolation anchor synchronized with AudioEngine snapshots.
  useEffect(() => {
    clockRef.current = {
      baseTimeSec: player.currentTime,
      baseWallMs: typeof performance !== "undefined" ? performance.now() : Date.now(),
      isPlaying: player.isPlaying && player.track?.id === track.id,
    };
  }, [player.currentTime, player.isPlaying, player.track?.id, track.id]);

  const parsed = useMemo(
    () => (lyrics ? parseLyrics(lyrics.content, lyrics.format) : null),
    [lyrics],
  );

  const totalOffsetMs = (lyrics?.syncOffsetMs ?? 0) + (parsed?.headerOffsetMs ?? 0) + localOffsetMs;

  // Clean up manual scroll debounce timer on unmount.
  useEffect(() => () => {
    if (manualScrollTimer.current) {
      clearTimeout(manualScrollTimer.current);
      manualScrollTimer.current = null;
    }
  }, []);

  // 60 fps animation loop: runs only while playing; paints once on pause/seek.
  useEffect(() => {
    if (!parsed || !parsed.synced || parsed.lines.length === 0) {
      return undefined;
    }
    let frameId = 0;
    let lastActive = -2;
    let cancelled = false;
    const isActivePlaying = player.isPlaying && player.track?.id === track.id;

    const paint = (): void => {
      const nowWall = typeof performance !== "undefined" ? performance.now() : Date.now();
      const { baseTimeSec, baseWallMs, isPlaying } = clockRef.current;
      const elapsedSec = isPlaying ? (nowWall - baseWallMs) / 1000 : 0;
      const currentMs = Math.max(0, (baseTimeSec + elapsedSec) * 1000);

      const nextActive = findActiveLyricIndex(parsed.lines, currentMs, totalOffsetMs);
      if (nextActive !== lastActive) {
        lastActive = nextActive;
        setActiveIndex(nextActive);
      }

      if (parsed.syncMode === "word" && nextActive >= 0) {
        const activeLine = parsed.lines[nextActive];
        activeLine?.words?.forEach((word, wordIndex) => {
          const element = wordRefs.current.get(`${activeLine.id}-${wordIndex}`);
          if (element) {
            const progress = computeWordProgress(word, currentMs, totalOffsetMs);
            element.style.setProperty("--sv-word-progress", `${Math.round(progress * 100)}%`);
          }
        });
      }
    };

    paint();
    if (!isActivePlaying) {
      return undefined;
    }

    const tick = (): void => {
      if (cancelled) {
        return;
      }
      paint();
      if (clockRef.current.isPlaying) {
        frameId = window.requestAnimationFrame(tick);
      }
    };

    frameId = window.requestAnimationFrame(tick);
    return () => {
      cancelled = true;
      window.cancelAnimationFrame(frameId);
    };
  }, [parsed, totalOffsetMs, player.isPlaying, player.currentTime, player.track?.id, track.id]);

  // Smooth auto-scroll when active line advances (unless paused by user).
  useEffect(() => {
    if (autoScrollPaused || activeIndex < 0) {
      return;
    }
    const element = lineRefs.current.get(activeIndex);
    const container = containerRef.current;
    if (!element || !container) {
      return;
    }
    const prefersReducedMotion = typeof window !== "undefined"
      && typeof window.matchMedia === "function"
      && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    programmaticScroll.current = true;
    const targetTop = element.offsetTop - container.clientHeight * 0.34;
    container.scrollTo({
      top: Math.max(0, targetTop),
      behavior: prefersReducedMotion ? "auto" : "smooth",
    });
    const resetTimer = window.setTimeout(() => {
      programmaticScroll.current = false;
    }, 360);
    return () => window.clearTimeout(resetTimer);
  }, [activeIndex, autoScrollPaused]);

  const handleUserScroll = (): void => {
    if (programmaticScroll.current) {
      return;
    }
    setAutoScrollPaused(true);
    if (manualScrollTimer.current) {
      clearTimeout(manualScrollTimer.current);
    }
    manualScrollTimer.current = setTimeout(() => {
      setAutoScrollPaused(false);
    }, 4500);
  };

  const adjustOffset = (deltaMs: number): void => {
    setLocalOffsetMs((prev) => {
      const next = Math.max(-10_000, Math.min(10_000, prev + deltaMs));
      saveLocalLyricsOffset(track.id, next);
      return next;
    });
  };

  const handleSeekLine = (startMs: number): void => {
    if (player.track?.id !== track.id) {
      return;
    }
    const targetSec = Math.max(0, (startMs - totalOffsetMs) / 1000);
    playerStore.seek(targetSec);
    setAutoScrollPaused(false);
  };

  const handleTranslate = (lang: TranslateLanguage | ""): void => {
    setTranslateLang(lang);
    if (!lang) {
      setTranslatedLines(null);
      return;
    }
    setTranslating(true);
    setError(null);
    void getLyricsService().translateForTrack(track.id, lang).then((res) => {
      setTranslatedLines(res.lines);
    }).catch(() => {
      setError("No se pudo traducir la letra en este momento.");
      setTranslateLang("");
      setTranslatedLines(null);
    }).finally(() => setTranslating(false));
  };

  if (loading) {
    return (
      <div className="lyrics-empty" role="status">
        <IconLyrics size={28} />
        <p>Buscando letras…</p>
      </div>
    );
  }

  return (
    <div className={compact ? "lyrics-view is-compact" : "lyrics-view"}>
      <div className="lyrics-toolbar">
        {parsed?.synced && (
          <div className="lyrics-sync-controls" role="group" aria-label="Ajuste de sincronía">
            <button
              type="button"
              className="lyrics-chip-btn"
              aria-label="Adelantar letras 0.1 segundos"
              onClick={() => adjustOffset(-100)}
            >
              -0.1s
            </button>
            <span className="lyrics-offset-label" title="Ajuste manual">
              {formatOffsetLabel(localOffsetMs)}
            </span>
            <button
              type="button"
              className="lyrics-chip-btn"
              aria-label="Retrasar letras 0.1 segundos"
              onClick={() => adjustOffset(100)}
            >
              +0.1s
            </button>
          </div>
        )}
        <div className="lyrics-action-btns">
          {autoScrollPaused && parsed?.synced && (
            <button
              type="button"
              className="lyrics-chip-btn active"
              onClick={() => setAutoScrollPaused(false)}
            >
              Sincronizar
            </button>
          )}
          {parsed && parsed.lines.length > 0 && (
            <select
              className="lyrics-lang-select"
              aria-label="Traducir letras"
              disabled={translating}
              value={translateLang}
              onChange={(event) => handleTranslate(event.currentTarget.value as TranslateLanguage | "")}
            >
              <option value="">{translating ? "Traduciendo…" : "Original"}</option>
              <option value="es">Español</option>
              <option value="en">English</option>
              <option value="pt">Português</option>
              <option value="fr">Français</option>
              <option value="it">Italiano</option>
              <option value="de">Deutsch</option>
              <option value="ja">日本語</option>
            </select>
          )}
          {parsed && parsed.lines.length > 0 && (
            <button
              type="button"
              className="icon-button lyrics-tool-icon"
              aria-label="Compartir tarjeta de letras"
              onClick={() => setShareOpen(true)}
            >
              <IconShare size={17} />
            </button>
          )}
          {auth.status === "authenticated" && (
            <button
              type="button"
              className="icon-button lyrics-tool-icon"
              aria-label="Editar letras"
              onClick={() => setEditorOpen(true)}
            >
              <IconEdit size={17} />
            </button>
          )}
        </div>
      </div>

      {error && (
        <div className="notice notice-error notice-with-action lyrics-notice" role="alert">
          <span>{error}</span>
          {!lyrics && (
            <button
              type="button"
              className="button button-secondary button-sm"
              onClick={() => setLoadRetryKey((prev) => prev + 1)}
            >
              Reintentar
            </button>
          )}
        </div>
      )}

      {!parsed || parsed.lines.length === 0 ? (
        <div className="lyrics-empty">
          <IconLyrics size={32} />
          <h3>Sin letras disponibles</h3>
          <p>
            No encontramos letras autorizadas para esta pista todavía.
          </p>
          {auth.status === "authenticated" && (
            <button
              type="button"
              className="button button-secondary"
              onClick={() => setEditorOpen(true)}
            >
              Añadir letras
            </button>
          )}
        </div>
      ) : (
        <div
          ref={containerRef}
          className={autoScrollPaused ? "lyrics-scroll is-scrolling" : "lyrics-scroll"}
          onScroll={handleUserScroll}
        >
          {parsed.lines.map((line, index) => {
            const prefersReducedMotion = typeof window !== "undefined"
              && typeof window.matchMedia === "function"
              && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
            const distance = parsed.synced && activeIndex >= 0
              ? Math.abs(index - activeIndex)
              : 0;
            const isActive = parsed.synced && index === activeIndex;
            const isPast = parsed.synced && activeIndex >= 0 && index < activeIndex;
            const blurLevel = !parsed.synced || prefersReducedMotion || autoScrollPaused || distance === 0
              ? 0
              : Math.min(1.4, distance * 0.45);

            if (line.isInstrumental) {
              return (
                <div
                  key={line.id}
                  ref={(node) => {
                    if (node) {
                      lineRefs.current.set(index, node);
                    } else {
                      lineRefs.current.delete(index);
                    }
                  }}
                  className={isActive ? "lyric-instrumental is-active" : "lyric-instrumental"}
                  aria-label="Pausa instrumental"
                >
                  <span />
                  <span />
                  <span />
                </div>
              );
            }

            if (!parsed.synced) {
              return (
                <p
                  key={line.id}
                  ref={(node) => {
                    if (node) {
                      lineRefs.current.set(index, node);
                    } else {
                      lineRefs.current.delete(index);
                    }
                  }}
                  className="lyric-line is-plain"
                >
                  {line.text}
                  {translatedLines && (() => {
                    const textIndex = parsed.lines
                      .slice(0, index)
                      .filter((item) => !item.isInstrumental).length;
                    const translation = translatedLines[textIndex];
                    return translation ? (
                      <span className="lyric-translation">{translation}</span>
                    ) : null;
                  })()}
                </p>
              );
            }

            return (
              <button
                type="button"
                key={line.id}
                ref={(node) => {
                  if (node) {
                    lineRefs.current.set(index, node);
                  } else {
                    lineRefs.current.delete(index);
                  }
                }}
                className={[
                  "lyric-line",
                  isActive ? "is-active" : "",
                  isPast ? "is-past" : "",
                ].filter(Boolean).join(" ")}
                aria-current={isActive ? "true" : undefined}
                style={blurLevel > 0 ? { filter: `blur(${blurLevel}px)` } : undefined}
                onClick={() => handleSeekLine(line.startMs)}
              >
                {line.words && line.words.length > 0 ? (
                  <span className="lyric-words">
                    {line.words.map((word, wordIndex) => (
                      <span
                        key={`${line.id}-${wordIndex}`}
                        ref={(node) => {
                          const key = `${line.id}-${wordIndex}`;
                          if (node) {
                            wordRefs.current.set(key, node);
                          } else {
                            wordRefs.current.delete(key);
                          }
                        }}
                        className="lyric-word"
                      >
                        {word.text}{" "}
                      </span>
                    ))}
                  </span>
                ) : (
                  line.text
                )}
                {translatedLines && (() => {
                  const textIndex = parsed.lines
                    .slice(0, index)
                    .filter((item) => !item.isInstrumental).length;
                  const translation = translatedLines[textIndex];
                  return translation ? (
                    <span className="lyric-translation">{translation}</span>
                  ) : null;
                })()}
              </button>
            );
          })}
        </div>
      )}

      {lyrics && (
        <p className="lyrics-source-note">
          Fuente: {formatLyricsSource(lyrics.source)}
          {parsed?.syncMode === "word"
            ? " · Sincronización por palabra"
            : parsed?.syncMode === "line"
              ? " · Sincronización por línea"
              : ""}
        </p>
      )}

      <LyricsEditorSheet
        open={editorOpen}
        track={track}
        initialLyrics={lyrics}
        onClose={() => setEditorOpen(false)}
        onSaved={(saved) => {
          setLyrics(saved);
          setTranslateLang("");
          setTranslatedLines(null);
          setError(null);
        }}
      />

      {parsed && parsed.lines.length > 0 && (
        <LyricsShareSheet
          open={shareOpen}
          track={track}
          lines={parsed.lines}
          onClose={() => setShareOpen(false)}
        />
      )}
    </div>
  );
}

export default function LyricsView({
  track,
  compact = false,
}: {
  track: PublicTrack | null;
  compact?: boolean;
}) {
  if (!track) {
    return (
      <div className="lyrics-empty">
        <IconLyrics size={32} />
        <h3>Sin pista activa</h3>
        <p>Reproduce una canción para ver sus letras sincronizadas.</p>
      </div>
    );
  }
  return <LyricsViewContent key={track.id} track={track} compact={compact} />;
}
