import type { PublicTrack } from "../schemas/track";

export interface ImportedTrackMetadata {
  title: string;
  artist: string;
  album?: string;
  durationMs?: number;
}

export interface TrackMatchResult {
  input: ImportedTrackMetadata;
  matchedTrack: PublicTrack | null;
  confidence: number;
}

export function normalizeTrackText(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\(.*?\)|\[.*?\]/g, " ")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function tokenSet(value: string): Set<string> {
  const normalized = normalizeTrackText(value);
  return new Set(normalized ? normalized.split(" ") : []);
}

export function textSimilarity(left: string, right: string): number {
  const normLeft = normalizeTrackText(left);
  const normRight = normalizeTrackText(right);
  if (!normLeft || !normRight) {
    return 0;
  }
  if (normLeft === normRight) {
    return 1;
  }
  const setA = tokenSet(left);
  const setB = tokenSet(right);
  let overlap = 0;
  for (const token of setA) {
    if (setB.has(token)) {
      overlap += 1;
    }
  }
  const union = new Set([...setA, ...setB]).size;
  return union === 0 ? 0 : overlap / union;
}

function splitCsvLine(line: string): string[] {
  const cells: string[] = [];
  let current = "";
  let inQuotes = false;

  for (let index = 0; index < line.length; index += 1) {
    const ch = line[index]!;
    if (ch === "\"") {
      if (inQuotes && line[index + 1] === "\"") {
        current += "\"";
        index += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === "," && !inQuotes) {
      cells.push(current.trim());
      current = "";
    } else {
      current += ch;
    }
  }
  cells.push(current.trim());
  return cells;
}

/**
 * Parses playlist metadata from JSON, Exportify/Spotify-style CSV,
 * or plain `Artist - Title` text lines. No external scraping is performed.
 */
export function parsePlaylistImportText(raw: string): ImportedTrackMetadata[] {
  const trimmed = raw.trim();
  if (!trimmed) {
    return [];
  }

  // Try JSON array format first.
  if (trimmed.startsWith("[")) {
    try {
      const parsed: unknown = JSON.parse(trimmed);
      if (Array.isArray(parsed)) {
        const items: ImportedTrackMetadata[] = [];
        for (const entry of parsed) {
          if (!entry || typeof entry !== "object") {
            continue;
          }
          const rec = entry as Record<string, unknown>;
          const title = typeof rec.title === "string"
            ? rec.title.trim()
            : typeof rec.name === "string"
              ? rec.name.trim()
              : "";
          const artist = typeof rec.artist === "string"
            ? rec.artist.trim()
            : typeof rec.artists === "string"
              ? rec.artists.trim()
              : "";
          if (!title) {
            continue;
          }
          const album = typeof rec.album === "string" && rec.album.trim()
            ? rec.album.trim()
            : undefined;
          const durationMs = typeof rec.durationMs === "number" && Number.isFinite(rec.durationMs)
            ? rec.durationMs
            : undefined;
          items.push({
            title,
            artist,
            ...(album ? { album } : {}),
            ...(durationMs !== undefined ? { durationMs } : {}),
          });
        }
        return items;
      }
    } catch {
      // Fall through to CSV / plain text parsing.
    }
  }

  const lines = trimmed.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  if (lines.length === 0) {
    return [];
  }

  // Check if first line looks like a CSV header.
  const headerLower = lines[0]!.toLowerCase();
  if (lines.length >= 2 && headerLower.includes(",") && (headerLower.includes("track") || headerLower.includes("title"))) {
    const headers = splitCsvLine(lines[0]!).map((item) => item.toLowerCase());
    const titleIdx = headers.findIndex((h) => h.includes("track name") || h === "title" || h === "name");
    const artistIdx = headers.findIndex((h) => h.includes("artist"));
    const albumIdx = headers.findIndex((h) => h.includes("album"));
    const durationIdx = headers.findIndex((h) => h.includes("duration"));

    if (titleIdx >= 0) {
      const items: ImportedTrackMetadata[] = [];
      for (let index = 1; index < lines.length; index += 1) {
        const cols = splitCsvLine(lines[index]!);
        const title = cols[titleIdx]?.trim() ?? "";
        if (!title) {
          continue;
        }
        const artist = artistIdx >= 0 ? (cols[artistIdx]?.trim() ?? "") : "";
        const album = albumIdx >= 0 && cols[albumIdx]?.trim() ? cols[albumIdx]!.trim() : undefined;
        const durationRaw = durationIdx >= 0 ? Number(cols[durationIdx]) : Number.NaN;
        items.push({
          title,
          artist,
          ...(album ? { album } : {}),
          ...(Number.isFinite(durationRaw) && durationRaw > 0 ? { durationMs: durationRaw } : {}),
        });
      }
      return items;
    }
  }

  // Fallback: plain text lines `Artist - Title` or just `Title`.
  return lines.map((line) => {
    const separator = line.indexOf(" - ");
    if (separator > 0) {
      return {
        artist: line.slice(0, separator).trim(),
        title: line.slice(separator + 3).trim(),
      };
    }
    return { artist: "", title: line };
  }).filter((item) => item.title.length > 0);
}

export function matchImportedTracks(
  imported: readonly ImportedTrackMetadata[],
  catalog: readonly PublicTrack[],
  minConfidence = 0.62,
): TrackMatchResult[] {
  return imported.map((input) => {
    let bestTrack: PublicTrack | null = null;
    let bestScore = 0;

    for (const candidate of catalog) {
      const titleScore = textSimilarity(input.title, candidate.title);
      const artistScore = input.artist
        ? textSimilarity(input.artist, candidate.artist.name)
        : 0.7;
      let score = titleScore * 0.68 + artistScore * 0.32;

      if (input.durationMs !== undefined && candidate.durationMs > 0) {
        const diffSec = Math.abs(input.durationMs - candidate.durationMs) / 1000;
        if (diffSec <= 4) {
          score = Math.min(1, score + 0.08);
        } else if (diffSec > 25) {
          score *= 0.85;
        }
      }

      if (score > bestScore) {
        bestScore = score;
        bestTrack = candidate;
      }
    }

    const matched = bestTrack && bestScore >= minConfidence ? bestTrack : null;
    return {
      input,
      matchedTrack: matched,
      confidence: Number(bestScore.toFixed(2)),
    };
  });
}
