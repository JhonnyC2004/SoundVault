import { describe, expect, it } from "vitest";

import type { RecommendationsRepositoryPort } from "../repositories/recommendations-repository.js";
import type { PublicTrackRecord } from "../repositories/track-repository.js";
import { RecommendationsService } from "./recommendations-service.js";

function makeTrack(
  index: number,
  artistId: string,
  artistName: string,
  albumId: string | null = null,
): PublicTrackRecord {
  return {
    id: `00000000-0000-4000-8000-${String(index).padStart(12, "0")}`,
    title: `Track ${index}`,
    durationMs: 180_000,
    mimeType: "audio/wav",
    sizeBytes: BigInt(1000),
    checksum: "abc",
    version: 1,
    licenseName: "CC0",
    sourceAttribution: null,
    createdAt: new Date(`2026-12-${String((index % 20) + 1).padStart(2, "0")}T12:00:00Z`),
    artist: { id: artistId, name: artistName },
    album: albumId ? { id: albumId, title: `Album ${albumId}` } : null,
  };
}

const CATALOG: PublicTrackRecord[] = [
  makeTrack(1, "art-a", "Alpha", "alb-1"),
  makeTrack(2, "art-a", "Alpha", "alb-1"),
  makeTrack(3, "art-a", "Alpha", "alb-2"),
  makeTrack(4, "art-b", "Beta", "alb-3"),
  makeTrack(5, "art-c", "Gamma", "alb-4"),
];

function makeRepo(
  tracks: PublicTrackRecord[],
  history: Array<{ artistId: string; artistName: string; trackId: string }> = [],
  favorites: string[] = [],
): RecommendationsRepositoryPort {
  return {
    async listVisibleTracks() {
      return tracks;
    },
    async listUserHistoryArtistIds() {
      return history;
    },
    async listUserFavoriteTrackIds() {
      return favorites;
    },
    async findTrackSeed(trackId) {
      return tracks.find((track) => track.id === trackId) ?? null;
    },
  };
}

describe("RecommendationsService", () => {
  it("produces deterministic daily mixes for the same date", async () => {
    const repo = makeRepo(CATALOG);
    const fixedDate = () => new Date("2026-12-25T15:00:00Z");
    const service = new RecommendationsService(repo, fixedDate);

    const first = await service.getDiscover(undefined);
    const second = await service.getDiscover(undefined);

    expect(first.dateKey).toBe("2026-12-25");
    expect(first.dailyMix.map((track) => track.id)).toEqual(
      second.dailyMix.map((track) => track.id),
    );
    expect(first.becauseYouListen).toBeNull();
  });

  it("highlights top artist affinity for authenticated listeners", async () => {
    const repo = makeRepo(
      CATALOG,
      [
        { artistId: "art-a", artistName: "Alpha", trackId: CATALOG[0]!.id },
        { artistId: "art-a", artistName: "Alpha", trackId: CATALOG[1]!.id },
        { artistId: "art-b", artistName: "Beta", trackId: CATALOG[3]!.id },
      ],
      [CATALOG[2]!.id],
    );
    const service = new RecommendationsService(repo, () => new Date("2026-12-25T15:00:00Z"));
    const discover = await service.getDiscover("user-1");

    expect(discover.becauseYouListen?.artist).toEqual({ id: "art-a", name: "Alpha" });
    expect(discover.becauseYouListen?.tracks.every((track) => track.artist.id === "art-a")).toBe(true);
    expect(discover.recommended[0]?.id).toBe(CATALOG[2]!.id);
  });

  it("builds radio excluding seed track and prioritizing same artist/album", async () => {
    const repo = makeRepo(CATALOG);
    const service = new RecommendationsService(repo);
    const radio = await service.getRadio(CATALOG[0]!.id, undefined, 10);

    expect(radio.seedTrackId).toBe(CATALOG[0]!.id);
    expect(radio.items.some((item) => item.id === CATALOG[0]!.id)).toBe(false);
    expect(radio.items).toHaveLength(CATALOG.length - 1);
    expect(radio.items[0]?.artist.id).toBe("art-a");
  });
});
