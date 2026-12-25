import { describe, expect, it } from "vitest";

import type { PublicTrack } from "../schemas/track";
import { groupOfflineTracksByAlbum } from "./offline-albums";

function makeTrack(id: string, albumId: string | null, albumTitle?: string): PublicTrack {
  return {
    id,
    title: `Track ${id}`,
    durationMs: 120_000,
    mimeType: "audio/wav",
    sizeBytes: 1000,
    checksum: "abc",
    coverUrl: null,
    version: 1,
    licenseName: "CC0",
    sourceAttribution: null,
    createdAt: "2026-12-25T12:00:00.000Z",
    artist: { id: "00000000-0000-4000-8000-000000000001", name: "Artist" },
    album: albumId ? { id: albumId, title: albumTitle ?? "Album" } : null,
  };
}

describe("offline-albums", () => {
  it("groups albums with 2+ tracks and leaves singletons in singles", () => {
    const groups = groupOfflineTracksByAlbum([
      makeTrack("t1", "a1", "Noche"),
      makeTrack("t2", "a1", "Noche"),
      makeTrack("t3", "a2", "Suelto"),
      makeTrack("t4", null),
    ]);

    expect(groups.albums).toHaveLength(1);
    expect(groups.albums[0]?.title).toBe("Noche");
    expect(groups.albums[0]?.tracks).toHaveLength(2);
    expect(groups.singles.map((track) => track.id)).toEqual(["t4", "t3"]);
  });
});
