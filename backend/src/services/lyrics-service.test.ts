import { describe, expect, it, vi } from "vitest";

import type {
  TrackLyricsRecord,
  UpsertLyricsInput,
} from "../repositories/lyrics-repository.js";
import {
  LyricsService,
  type LyricsRepositoryPort,
  type TrackForLyrics,
} from "./lyrics-service.js";

const PUBLIC_TRACK: TrackForLyrics = {
  id: "11111111-1111-4111-8111-111111111111",
  title: "Aurora",
  visibility: "PUBLIC",
  uploadedById: "owner-1",
  durationMs: 180_000,
  artistName: "Echoes",
  albumTitle: "Horizon",
};

const PRIVATE_TRACK: TrackForLyrics = {
  ...PUBLIC_TRACK,
  id: "22222222-2222-4222-8222-222222222222",
  visibility: "PRIVATE",
};

function makeRecord(overrides: Partial<TrackLyricsRecord> = {}): TrackLyricsRecord {
  return {
    id: "33333333-3333-4333-8333-333333333333",
    trackId: PUBLIC_TRACK.id,
    format: "LRC",
    content: "[00:01.00] Hola mundo",
    language: "es",
    source: "MANUAL",
    syncOffsetMs: 0,
    updatedAt: new Date("2026-12-25T12:00:00.000Z"),
    ...overrides,
  };
}

function makeRepository(
  tracks: TrackForLyrics[],
  initialLyrics: TrackLyricsRecord | null = null,
): LyricsRepositoryPort & { upserted: UpsertLyricsInput[]; deletedCount: number } {
  let current = initialLyrics;
  const upserted: UpsertLyricsInput[] = [];
  let deletedCount = 0;

  return {
    upserted,
    get deletedCount() {
      return deletedCount;
    },
    async findByTrackId(trackId) {
      return current?.trackId === trackId ? current : null;
    },
    async upsert(input) {
      upserted.push(input);
      current = makeRecord({
        trackId: input.trackId,
        format: input.format,
        content: input.content,
        language: input.language,
        source: input.source,
        syncOffsetMs: input.syncOffsetMs,
      });
      return current;
    },
    async deleteByTrackId(trackId) {
      if (current?.trackId === trackId) {
        current = null;
        deletedCount += 1;
        return true;
      }
      return false;
    },
    async findTrackForLyrics(trackId) {
      return tracks.find((item) => item.id === trackId) ?? null;
    },
  };
}

describe("LyricsService", () => {
  it("returns cached lyrics without calling external provider", async () => {
    const repo = makeRepository([PUBLIC_TRACK], makeRecord());
    const fetcher = vi.fn<typeof fetch>();
    const service = new LyricsService(repo, { fetcher });

    const result = await service.getForTrack(PUBLIC_TRACK.id, undefined);
    expect(result.format).toBe("LRC");
    expect(result.content).toBe("[00:01.00] Hola mundo");
    expect(fetcher).not.toHaveBeenCalled();
  });

  it("fetches synced lyrics from LRCLib for public tracks and caches them", async () => {
    const repo = makeRepository([PUBLIC_TRACK]);
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(
        JSON.stringify({ syncedLyrics: "[00:02.50] Linea desde LRCLib" }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );
    const service = new LyricsService(repo, { fetcher });

    const result = await service.getForTrack(PUBLIC_TRACK.id, undefined);
    expect(result.source).toBe("LRCLIB");
    expect(result.format).toBe("LRC");
    expect(repo.upserted).toHaveLength(1);
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it("hides private tracks from non-owners", async () => {
    const repo = makeRepository([PRIVATE_TRACK], makeRecord({ trackId: PRIVATE_TRACK.id }));
    const service = new LyricsService(repo, { enableExternalLookup: false });

    await expect(service.getForTrack(PRIVATE_TRACK.id, "other-user"))
      .rejects.toMatchObject({ statusCode: 404, code: "TRACK_NOT_FOUND" });
  });

  it("allows only the uploader to edit or delete lyrics", async () => {
    const repo = makeRepository([PUBLIC_TRACK]);
    const service = new LyricsService(repo, { enableExternalLookup: false });

    await expect(service.upsertForTrack(PUBLIC_TRACK.id, "intruder", {
      format: "PLAIN",
      content: "No autorizado",
      language: "es",
      syncOffsetMs: 0,
    })).rejects.toMatchObject({ statusCode: 403, code: "FORBIDDEN" });

    const saved = await service.upsertForTrack(PUBLIC_TRACK.id, "owner-1", {
      format: "LRC",
      content: "[00:05.00] Propia",
      language: "es",
      syncOffsetMs: 100,
    });
    expect(saved.syncOffsetMs).toBe(100);

    await service.deleteForTrack(PUBLIC_TRACK.id, "owner-1");
    expect(repo.deletedCount).toBe(1);
  });

  it("translates lyric lines cleanly and caches the result", async () => {
    const repo = makeRepository([PUBLIC_TRACK], makeRecord());
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(
        JSON.stringify([[["Hello world\n", "Hola mundo\n"], ["Second line", "Segunda linea"]]]),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );
    const service = new LyricsService(repo, { fetcher, enableExternalLookup: false });

    const first = await service.translateForTrack(PUBLIC_TRACK.id, undefined, "en", ["Hola mundo", "Segunda linea"]);
    const second = await service.translateForTrack(PUBLIC_TRACK.id, undefined, "en", ["Hola mundo", "Segunda linea"]);

    expect(first.lines).toEqual(["Hello world", "Second line"]);
    expect(second).toEqual(first);
    expect(fetcher).toHaveBeenCalledTimes(1);
  });
});
