import type { LyricsFormat } from "../schemas/lyrics";

export interface LyricWord {
  text: string;
  startMs: number;
  endMs: number;
}

export interface LyricLine {
  id: string;
  text: string;
  startMs: number;
  endMs: number;
  words?: LyricWord[];
  isInstrumental?: boolean;
}

export interface ParsedLyrics {
  synced: boolean;
  syncMode: "none" | "line" | "word";
  lines: LyricLine[];
  headerOffsetMs: number;
}

const LRC_TIMESTAMP_RE = /\[(\d{1,2}):(\d{2})(?:[.:](\d{1,3}))?\]/g;
const LRC_OFFSET_RE = /^\[offset:\s*([+-]?\d+)\s*\]$/i;
const LRC_WORD_TAG_RE = /<(\d{1,2}):(\d{2})(?:[.:](\d{1,3}))?>\s*([^<]*)/g;
const INSTRUMENTAL_GAP_MS = 5000;

function parseFractionMs(fraction: string | undefined): number {
  if (!fraction) {
    return 0;
  }
  if (fraction.length === 1) {
    return Number(fraction) * 100;
  }
  if (fraction.length === 2) {
    return Number(fraction) * 10;
  }
  return Number(fraction.slice(0, 3));
}

function toMs(minutes: string, seconds: string, fraction?: string): number {
  return (Number(minutes) * 60 + Number(seconds)) * 1000 + parseFractionMs(fraction);
}

function parseEnhancedWords(text: string, lineStartMs: number): LyricWord[] | undefined {
  const matches = [...text.matchAll(LRC_WORD_TAG_RE)];
  if (matches.length === 0) {
    return undefined;
  }
  const words: LyricWord[] = [];
  for (let index = 0; index < matches.length; index += 1) {
    const match = matches[index]!;
    const startMs = toMs(match[1]!, match[2]!, match[3]);
    const nextMatch = matches[index + 1];
    const endMs = nextMatch
      ? toMs(nextMatch[1]!, nextMatch[2]!, nextMatch[3])
      : Math.max(startMs + 450, lineStartMs + 450);
    const wordText = (match[4] ?? "").trim();
    if (wordText.length > 0) {
      words.push({
        text: wordText,
        startMs,
        endMs: Math.max(startMs + 80, endMs),
      });
    }
  }
  return words.length > 0 ? words : undefined;
}

function insertInstrumentalGaps(lines: LyricLine[]): LyricLine[] {
  if (lines.length === 0) {
    return lines;
  }
  const output: LyricLine[] = [];
  if ((lines[0]?.startMs ?? 0) >= INSTRUMENTAL_GAP_MS) {
    output.push({
      id: "inst-intro",
      text: "···",
      startMs: 0,
      endMs: lines[0]!.startMs,
      isInstrumental: true,
    });
  }
  for (let index = 0; index < lines.length; index += 1) {
    const current = lines[index]!;
    output.push(current);
    const next = lines[index + 1];
    if (next && next.startMs - current.endMs >= INSTRUMENTAL_GAP_MS) {
      output.push({
        id: `inst-${index}`,
        text: "···",
        startMs: current.endMs,
        endMs: next.startMs,
        isInstrumental: true,
      });
    }
  }
  return output;
}

function finalizeSyncedLines(rawLines: LyricLine[]): LyricLine[] {
  const sorted = [...rawLines].sort((a, b) => a.startMs - b.startMs);
  for (let index = 0; index < sorted.length; index += 1) {
    const current = sorted[index]!;
    const next = sorted[index + 1];
    if (current.endMs <= current.startMs) {
      current.endMs = next ? Math.max(current.startMs + 250, next.startMs) : current.startMs + 4000;
    }
    if (current.words && current.words.length > 0) {
      const lastWord = current.words[current.words.length - 1]!;
      current.endMs = Math.max(current.endMs, lastWord.endMs);
    }
  }
  return insertInstrumentalGaps(sorted);
}

function parsePlain(content: string): ParsedLyrics {
  const lines = content
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0)
    .map((text, index): LyricLine => ({
      id: `plain-${index}`,
      text,
      startMs: 0,
      endMs: 0,
    }));
  return { synced: false, syncMode: "none", lines, headerOffsetMs: 0 };
}

function parseLrc(content: string): ParsedLyrics {
  let headerOffsetMs = 0;
  let hasWords = false;
  const rawLines: LyricLine[] = [];

  content.split(/\r?\n/).forEach((rawLine, lineIndex) => {
    const trimmed = rawLine.trim();
    if (!trimmed) {
      return;
    }
    const offsetMatch = trimmed.match(LRC_OFFSET_RE);
    if (offsetMatch) {
      headerOffsetMs = Number(offsetMatch[1]);
      return;
    }
    const timestamps = [...trimmed.matchAll(LRC_TIMESTAMP_RE)];
    if (timestamps.length === 0) {
      return;
    }
    const bodyRaw = trimmed.replace(LRC_TIMESTAMP_RE, "").trim();
    const cleanText = bodyRaw.replace(LRC_WORD_TAG_RE, (_all, _m, _s, _f, word: string) => `${word}`).trim();
    if (!cleanText) {
      return;
    }
    timestamps.forEach((stamp, stampIndex) => {
      const startMs = toMs(stamp[1]!, stamp[2]!, stamp[3]);
      const words = parseEnhancedWords(bodyRaw, startMs);
      if (words) {
        hasWords = true;
      }
      rawLines.push({
        id: `lrc-${lineIndex}-${stampIndex}`,
        text: words ? words.map((item) => item.text).join(" ") : cleanText,
        startMs,
        endMs: 0,
        ...(words ? { words } : {}),
      });
    });
  });

  if (rawLines.length === 0) {
    return parsePlain(content);
  }

  return {
    synced: true,
    syncMode: hasWords ? "word" : "line",
    lines: finalizeSyncedLines(rawLines),
    headerOffsetMs,
  };
}

function parseClockTimeMs(value: string | null): number | null {
  if (!value) {
    return null;
  }
  const trimmed = value.trim();
  const msMatch = trimmed.match(/^(\d+(?:\.\d+)?)s$/i);
  if (msMatch) {
    return Math.round(Number(msMatch[1]) * 1000);
  }
  const parts = trimmed.split(":").map(Number);
  if (parts.some((part) => !Number.isFinite(part))) {
    return null;
  }
  if (parts.length === 3) {
    return Math.round(((parts[0]! * 3600) + (parts[1]! * 60) + parts[2]!) * 1000);
  }
  if (parts.length === 2) {
    return Math.round(((parts[0]! * 60) + parts[1]!) * 1000);
  }
  return null;
}

function parseTtml(content: string): ParsedLyrics {
  if (typeof DOMParser === "undefined") {
    return parsePlain(content);
  }
  try {
    const parser = new DOMParser();
    const doc = parser.parseFromString(content, "application/xml");
    const paragraphs = [...doc.getElementsByTagName("p")];
    if (paragraphs.length === 0) {
      return parsePlain(content);
    }
    let hasWords = false;
    const rawLines: LyricLine[] = [];
    paragraphs.forEach((paragraph, index) => {
      const startMs = parseClockTimeMs(paragraph.getAttribute("begin"));
      if (startMs === null) {
        return;
      }
      const endMs = parseClockTimeMs(paragraph.getAttribute("end")) ?? 0;
      const spans = [...paragraph.getElementsByTagName("span")];
      const words: LyricWord[] = [];
      spans.forEach((span) => {
        const wStart = parseClockTimeMs(span.getAttribute("begin"));
        const wEnd = parseClockTimeMs(span.getAttribute("end"));
        const wText = span.textContent?.trim() ?? "";
        if (wStart !== null && wText.length > 0) {
          words.push({
            text: wText,
            startMs: wStart,
            endMs: wEnd !== null && wEnd > wStart ? wEnd : wStart + 350,
          });
        }
      });
      const text = (paragraph.textContent ?? "").replace(/\s+/g, " ").trim();
      if (!text) {
        return;
      }
      if (words.length > 0) {
        hasWords = true;
      }
      rawLines.push({
        id: `ttml-${index}`,
        text,
        startMs,
        endMs,
        ...(words.length > 0 ? { words } : {}),
      });
    });

    if (rawLines.length === 0) {
      return parsePlain(content);
    }
    return {
      synced: true,
      syncMode: hasWords ? "word" : "line",
      lines: finalizeSyncedLines(rawLines),
      headerOffsetMs: 0,
    };
  } catch {
    return parsePlain(content);
  }
}

export function parseLyrics(content: string, format: LyricsFormat): ParsedLyrics {
  if (!content.trim()) {
    return { synced: false, syncMode: "none", lines: [], headerOffsetMs: 0 };
  }
  if (format === "LRC") {
    return parseLrc(content);
  }
  if (format === "TTML") {
    return parseTtml(content);
  }
  return parsePlain(content);
}

/**
 * Binary-searches the active lyric line index for 60 fps animation loops.
 * Returns -1 before the first line starts.
 */
export function findActiveLyricIndex(
  lines: readonly LyricLine[],
  currentMs: number,
  offsetMs = 0,
): number {
  if (lines.length === 0) {
    return -1;
  }
  const adjustedMs = currentMs + offsetMs;
  let low = 0;
  let high = lines.length - 1;
  let result = -1;
  while (low <= high) {
    const mid = (low + high) >> 1;
    const line = lines[mid]!;
    if (line.startMs <= adjustedMs) {
      result = mid;
      low = mid + 1;
    } else {
      high = mid - 1;
    }
  }
  return result;
}

export function computeWordProgress(
  word: LyricWord,
  currentMs: number,
  offsetMs = 0,
): number {
  const adjusted = currentMs + offsetMs;
  if (adjusted <= word.startMs) {
    return 0;
  }
  if (adjusted >= word.endMs) {
    return 1;
  }
  const span = Math.max(1, word.endMs - word.startMs);
  return (adjusted - word.startMs) / span;
}
