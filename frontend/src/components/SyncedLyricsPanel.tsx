import { useEffect, useMemo, useRef, useState } from "react";

import type { LyricsFormat } from "../schemas/lyrics";
import { findActiveLyricIndex, parseLyrics } from "../services/lyrics-parser";

export interface SyncedLyricsPanelProps {
  content: string;
  format?: LyricsFormat;
  currentTime: number;
  onSeek: (seconds: number) => void;
  compact?: boolean;
  ariaLabel?: string;
}

export default function SyncedLyricsPanel({
  content,
  format = "PLAIN",
  currentTime,
  onSeek,
  compact = false,
  ariaLabel = "Letras sincronizadas",
}: SyncedLyricsPanelProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const lineRefs = useRef(new Map<number, HTMLElement>());
  const manualScrollTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const programmaticScroll = useRef(false);
  const [autoScrollPaused, setAutoScrollPaused] = useState(false);

  const parsedLyrics = useMemo(
    () => parseLyrics(content, format),
    [content, format],
  );

  const activeLyricIdx = parsedLyrics.synced
    ? findActiveLyricIndex(parsedLyrics.lines, currentTime * 1000)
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
  }, [activeLyricIdx, autoScrollPaused]);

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
    <div
      ref={containerRef}
      className={compact ? "local-lyrics-card local-lyrics-card-compact" : "local-lyrics-card"}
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
              onSeek(line.startMs / 1000);
              setAutoScrollPaused(false);
            }}
          >
            {line.text}
          </button>
        );
      })}
    </div>
  );
}
