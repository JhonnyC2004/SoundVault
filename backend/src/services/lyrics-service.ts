import { z } from "zod";

import { HttpError } from "../errors/http-error.js";
import type {
  TrackLyricsRecord,
  UpsertLyricsInput,
} from "../repositories/lyrics-repository.js";
import type {
  LyricsResponse,
  UpsertLyricsBody,
} from "../validators/lyrics-schemas.js";

const LRCLIB_ENDPOINT = "https://lrclib.net/api/get";
const LRCLIB_TIMEOUT_MS = 4500;

const LrcLibResponseSchema = z.object({
  syncedLyrics: z.string().nullable().optional(),
  plainLyrics: z.string().nullable().optional(),
});

export interface TrackForLyrics {
  id: string;
  title: string;
  visibility: "PUBLIC" | "PRIVATE";
  uploadedById: string;
  durationMs: number;
  artistName: string;
  albumTitle: string | null;
}

export interface LyricsRepositoryPort {
  findByTrackId(trackId: string): Promise<TrackLyricsRecord | null>;
  upsert(input: UpsertLyricsInput): Promise<TrackLyricsRecord>;
  deleteByTrackId(trackId: string): Promise<boolean>;
  findTrackForLyrics(trackId: string): Promise<TrackForLyrics | null>;
}

function toResponse(record: TrackLyricsRecord): LyricsResponse {
  return {
    trackId: record.trackId,
    format: record.format,
    content: record.content,
    language: record.language,
    source: record.source,
    syncOffsetMs: record.syncOffsetMs,
    updatedAt: record.updatedAt.toISOString(),
  };
}

export interface LyricsServiceOptions {
  fetcher?: typeof fetch;
  enableExternalLookup?: boolean;
}

export class LyricsService {
  private readonly fetcher: typeof fetch;
  private readonly enableExternalLookup: boolean;

  constructor(
    private readonly repository: LyricsRepositoryPort,
    options: LyricsServiceOptions = {},
  ) {
    this.fetcher = options.fetcher ?? fetch;
    this.enableExternalLookup = options.enableExternalLookup ?? true;
  }

  async getForTrack(
    trackId: string,
    userId: string | undefined,
  ): Promise<LyricsResponse> {
    const track = await this.requireVisibleTrack(trackId, userId);
    const cached = await this.repository.findByTrackId(track.id);
    if (cached) {
      return toResponse(cached);
    }

    if (this.enableExternalLookup && track.visibility === "PUBLIC") {
      const fetched = await this.lookupFromLrcLib(track);
      if (fetched) {
        const stored = await this.repository.upsert({
          trackId: track.id,
          format: fetched.format,
          content: fetched.content,
          language: "und",
          source: "LRCLIB",
          syncOffsetMs: 0,
        });
        return toResponse(stored);
      }
    }

    throw new HttpError(404, "LYRICS_NOT_FOUND", "No hay letras disponibles para esta pista.");
  }

  async upsertForTrack(
    trackId: string,
    userId: string,
    body: UpsertLyricsBody,
  ): Promise<LyricsResponse> {
    const track = await this.requireOwnedTrack(trackId, userId);
    const saved = await this.repository.upsert({
      trackId: track.id,
      format: body.format,
      content: body.content,
      language: body.language,
      source: "MANUAL",
      syncOffsetMs: body.syncOffsetMs,
    });
    return toResponse(saved);
  }

  async deleteForTrack(
    trackId: string,
    userId: string,
  ): Promise<void> {
    const track = await this.requireOwnedTrack(trackId, userId);
    await this.repository.deleteByTrackId(track.id);
  }

  private async requireVisibleTrack(
    trackId: string,
    userId: string | undefined,
  ): Promise<TrackForLyrics> {
    const track = await this.repository.findTrackForLyrics(trackId);
    if (!track || (track.visibility === "PRIVATE" && track.uploadedById !== userId)) {
      throw new HttpError(404, "TRACK_NOT_FOUND", "Pista no encontrada.");
    }
    return track;
  }

  private async requireOwnedTrack(
    trackId: string,
    userId: string,
  ): Promise<TrackForLyrics> {
    const track = await this.repository.findTrackForLyrics(trackId);
    if (!track) {
      throw new HttpError(404, "TRACK_NOT_FOUND", "Pista no encontrada.");
    }
    if (track.uploadedById !== userId) {
      throw new HttpError(403, "FORBIDDEN", "Solo quien subió la pista puede editar sus letras.");
    }
    return track;
  }

  private async lookupFromLrcLib(
    track: TrackForLyrics,
  ): Promise<{ format: "LRC" | "PLAIN"; content: string } | null> {
    const url = new URL(LRCLIB_ENDPOINT);
    url.searchParams.set("track_name", track.title);
    url.searchParams.set("artist_name", track.artistName);
    if (track.albumTitle) {
      url.searchParams.set("album_name", track.albumTitle);
    }
    if (track.durationMs > 0) {
      url.searchParams.set("duration", String(Math.round(track.durationMs / 1000)));
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), LRCLIB_TIMEOUT_MS);
    try {
      const response = await this.fetcher(url, {
        signal: controller.signal,
        headers: {
          Accept: "application/json",
          "User-Agent": "SoundVault/0.1 (lyrics cache lookup)",
        },
      });
      if (!response.ok) {
        return null;
      }
      const parsed = LrcLibResponseSchema.safeParse(await response.json());
      if (!parsed.success) {
        return null;
      }
      const synced = parsed.data.syncedLyrics?.trim();
      if (synced) {
        return { format: "LRC", content: synced };
      }
      const plain = parsed.data.plainLyrics?.trim();
      if (plain) {
        return { format: "PLAIN", content: plain };
      }
      return null;
    } catch {
      return null;
    } finally {
      clearTimeout(timeout);
    }
  }
}
