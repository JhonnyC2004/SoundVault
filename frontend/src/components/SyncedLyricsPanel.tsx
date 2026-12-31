import { useEffect, useMemo, useRef, useState } from "react";

import { usePrefersReducedMotion } from "../hooks/usePrefersReducedMotion";
import type { LyricsFormat } from "../schemas/lyrics";
import { findActiveLyricIndex, parseLyrics } from "../services/lyrics-parser";

function formatOffset(offsetMs: number): string {
  const sec = (offsetMs / 1000).toFixed(1);
  return offsetMs > 0 ? `+${sec}s` : `${sec}s`;
}

export interface SyncedLyricsPanelProps {
  content: string;
  format?: LyricsFormat;
  currentTime: number;
  onSeek: (seconds: number) => void;
  compact?: boolean;
  fillHeight?: boolean;
  ariaLabel?: string;
}

export default function SyncedLyricsPanel({
  content,
  format = "PLAIN",
  currentTime,
  onSeek,
  compact = false,
  fillHeight = false,
  ariaLabel = "Letras sincronizadas",
}: SyncedLyricsPanelProps) {
  const prefersReducedMotion = usePrefersReducedMotion();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const lineRefs = useRef(new Map<number, HTMLElement>());
  const manualScrollTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const programmaticScroll = useRef(false);
  const [autoScrollPaused, setAutoScrollPaused] = useState(false);
  const [offsetMs, setOffsetMs] = useState(0);

  const parsedLyrics = useMemo(
    () => parseLyrics(content, format),
    [content, format],
  );

  const activeLyricIdx = parsedLyrics.synced
    ? findActiveLyricIndex(parsedLyrics.lines, currentTime * 1000, offsetMs)
    : -1;

  useEffect(() => () => {
    if (manualScrollTimer.current) {
      clearTimeout(manualScrollTimer.current);
      manualScrollTimer.current = null;
    }
  }, []);

  useEffect(() => {
    if (autoScrollPaused || activeLyricIdx < 0) {
      return undefined;
    }
    const element = lineRefs.current.get(activeLyricIdx);
    const container = containerRef.current;
    if (!element || !container) {
      return undefined;
    }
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
  }, [activeLyricIdx, autoScrollPaused, prefersReducedMotion]);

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

  if (parsedLyrics.lines.length === 0) {
    return null;
  }

  return (
    <div className={compact ? "lyrics-view is-compact" : "lyrics-view"}>
      {parsedLyrics.synced && (
        <div className="lyrics-toolbar">
          <div className="lyrics-sync-controls" role="group" aria-label="Ajuste de sincronía">
            <button
              type="button"
              className="lyrics-chip-btn"
              aria-label="Adelantar letras 0.1 segundos"
              onClick={() => setOffsetMs((prev) => Math.max(-10_000, prev - 100))}
            >
              -0.1s
            </button>
            <span className="lyrics-offset-label" title="Ajuste manual">
              {formatOffset(offsetMs)}
            </span>
            <button
              type="button"
              className="lyrics-chip-btn"
              aria-label="Retrasar letras 0.1 segundos"
              onClick={() => setOffsetMs((prev) => Math.min(10_000, prev + 100))}
            >
              +0.1s
            </button>
          </div>
          {autoScrollPaused && (
            <button
              type="button"
              className="lyrics-chip-btn active"
              onClick={() => setAutoScrollPaused(false)}
            >
              Sincronizar
            </button>
          )}
        </div>
      )}
      <div
        ref={containerRef}
        className={[
          "local-lyrics-card",
          compact ? "local-lyrics-card-compact" : "",
          fillHeight ? "local-lyrics-card-fill" : "",
        ].filter(Boolean).join(" ")}
        aria-label={ariaLabel}
        onScroll={handleUserScroll}
      >
        {parsedLyrics.lines.map((line, index) => {
          const isActive = parsedLyrics.synced && index === activeLyricIdx;
          if (!parsedLyrics.synced) {
            return (
              <p key={line.id} className="lyric-line local-lyric-line is-plain">
                {line.text}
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
              aria-current={isActive ? "true" : undefined}
              className={isActive ? "lyric-line local-lyric-line is-active" : "lyric-line local-lyric-line"}
              onClick={() => {
                onSeek(Math.max(0, (line.startMs - offsetMs) / 1000));
                setAutoScrollPaused(false);
              }}
            >
              {line.text}
            </button>
          );
        })}
      </div>
    </div>
  );
}
