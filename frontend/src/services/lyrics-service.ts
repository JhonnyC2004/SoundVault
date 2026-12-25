import {
  TrackLyricsSchema,
  TranslatedLyricsResponseSchema,
  UpsertLyricsInputSchema,
  type TrackLyrics,
  type TranslateLanguage,
  type TranslatedLyricsResponse,
  type UpsertLyricsInput,
} from "../schemas/lyrics";
import { ApiClient, ApiRequestError, getApiClient } from "./api-client";

const OFFSET_STORAGE_PREFIX = "soundvault.lyricsOffset.";

export function loadLocalLyricsOffset(trackId: string): number {
  try {
    if (typeof localStorage === "undefined") {
      return 0;
    }
    const raw = localStorage.getItem(`${OFFSET_STORAGE_PREFIX}${trackId}`);
    if (!raw) {
      return 0;
    }
    const parsed = Number(raw);
    return Number.isFinite(parsed)
      ? Math.max(-10_000, Math.min(10_000, Math.round(parsed)))
      : 0;
  } catch {
    return 0;
  }
}

export function saveLocalLyricsOffset(trackId: string, offsetMs: number): void {
  try {
    if (typeof localStorage === "undefined") {
      return;
    }
    const safe = Math.max(-10_000, Math.min(10_000, Math.round(offsetMs)));
    localStorage.setItem(`${OFFSET_STORAGE_PREFIX}${trackId}`, String(safe));
  } catch {
    // Ignore storage quota errors cleanly.
  }
}

export class LyricsService {
  private readonly cache = new Map<string, TrackLyrics | null>();

  constructor(private readonly api: ApiClient = getApiClient()) {}

  async getForTrack(
    trackId: string,
    signal?: AbortSignal,
  ): Promise<TrackLyrics | null> {
    if (this.cache.has(trackId)) {
      return this.cache.get(trackId) ?? null;
    }
    try {
      const lyrics = await this.api.getJson(
        `/tracks/${encodeURIComponent(trackId)}/lyrics`,
        TrackLyricsSchema,
        signal,
      );
      this.cache.set(trackId, lyrics);
      return lyrics;
    } catch (error: unknown) {
      if (error instanceof ApiRequestError && error.status === 404) {
        this.cache.set(trackId, null);
        return null;
      }
      throw error;
    }
  }

  async saveForTrack(
    trackId: string,
    input: UpsertLyricsInput,
  ): Promise<TrackLyrics> {
    const validated = UpsertLyricsInputSchema.parse(input);
    const saved = await this.api.putJson(
      `/tracks/${encodeURIComponent(trackId)}/lyrics`,
      validated,
      TrackLyricsSchema,
    );
    this.cache.set(trackId, saved);
    return saved;
  }

  async deleteForTrack(trackId: string): Promise<void> {
    await this.api.deleteVoid(`/tracks/${encodeURIComponent(trackId)}/lyrics`);
    this.cache.set(trackId, null);
  }

  translateForTrack(
    trackId: string,
    lang: TranslateLanguage,
    signal?: AbortSignal,
  ): Promise<TranslatedLyricsResponse> {
    return this.api.getJson(
      `/tracks/${encodeURIComponent(trackId)}/lyrics/translate?lang=${encodeURIComponent(lang)}`,
      TranslatedLyricsResponseSchema,
      signal,
    );
  }

  invalidate(trackId: string): void {
    this.cache.delete(trackId);
  }
}

let singleton: LyricsService | undefined;

export function getLyricsService(): LyricsService {
  singleton ??= new LyricsService();
  return singleton;
}
