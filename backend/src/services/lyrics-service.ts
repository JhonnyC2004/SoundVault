import { z } from "zod";

import { HttpError } from "../errors/http-error.js";
import type {
  TrackLyricsRecord,
  UpsertLyricsInput,
} from "../repositories/lyrics-repository.js";
import type {
  LyricsResponse,
  TranslateLanguage,
  UpsertLyricsBody,
} from "../validators/lyrics-schemas.js";

const LRCLIB_ENDPOINT = "https://lrclib.net/api/get";
const LRCLIB_TIMEOUT_MS = 4500;
const TRANSLATE_ENDPOINT = "https://translate.googleapis.com/translate_a/single";
const TRANSLATE_TIMEOUT_MS = 6000;

export interface TranslatedLyricsResponse {
  trackId: string;
  targetLang: TranslateLanguage;
  lines: string[];
}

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
  private readonly translationCache = new Map<string, TranslatedLyricsResponse>();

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
    for (const key of this.translationCache.keys()) {
      if (key.startsWith(`${track.id}:`)) {
        this.translationCache.delete(key);
      }
    }
  }

  async translateForTrack(
    trackId: string,
    userId: string | undefined,
    targetLang: TranslateLanguage,
    sourceLines: string[],
  ): Promise<TranslatedLyricsResponse> {
    const track = await this.requireVisibleTrack(trackId, userId);
    const cachedLyrics = await this.repository.findByTrackId(track.id);
    const cacheKey = `${track.id}:${cachedLyrics?.updatedAt.toISOString() ?? "none"}:${targetLang}:${sourceLines.length}`;
    const hit = this.translationCache.get(cacheKey);
    if (hit) {
      return hit;
    }

    if (sourceLines.length === 0) {
      return { trackId: track.id, targetLang, lines: [] };
    }

    const joined = sourceLines.map((line) => line.replace(/\n/g, " ")).join("\n");
    const url = new URL(TRANSLATE_ENDPOINT);
    url.searchParams.set("client", "gtx");
    url.searchParams.set("sl", "auto");
    url.searchParams.set("tl", targetLang);
    url.searchParams.set("dt", "t");
    url.searchParams.set("q", joined);

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), TRANSLATE_TIMEOUT_MS);
    try {
      const response = await this.fetcher(url, { signal: controller.signal });
      if (!response.ok) {
        throw new HttpError(502, "TRANSLATE_UNAVAILABLE", "El servicio de traducción no respondió.");
      }
      const raw: unknown = await response.json();
      const translatedText = Array.isArray(raw) && Array.isArray(raw[0])
        ? raw[0]
          .map((segment) => (Array.isArray(segment) && typeof segment[0] === "string" ? segment[0] : ""))
          .join("")
        : "";
      if (!translatedText.trim()) {
        throw new HttpError(502, "TRANSLATE_UNAVAILABLE", "Respuesta de traducción vacía.");
      }
      const splitLines = translatedText.split(/\r?\n/);
      const aligned = sourceLines.map((_, index) => (splitLines[index] ?? "").trim());
      const result: TranslatedLyricsResponse = {
        trackId: track.id,
        targetLang,
        lines: aligned,
      };
      this.translationCache.set(cacheKey, result);
      return result;
    } catch (error: unknown) {
      if (error instanceof HttpError) {
        throw error;
      }
      throw new HttpError(502, "TRANSLATE_UNAVAILABLE", "No se pudieron traducir las letras.");
    } finally {
      clearTimeout(timeout);
    }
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
