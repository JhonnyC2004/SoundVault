import { describe, expect, it } from "vitest";

import { searchTrackToPublicTrack } from "./search";

describe("searchTrackToPublicTrack", () => {
  it("removes the search discriminant before passing a track to the player", () => {
    const track = {
      type: "track" as const,
      id: "00000000-0000-4000-8000-000000000001",
      title: "Test track",
      durationMs: 1000,
      mimeType: "audio/wav" as const,
      sizeBytes: 44,
      checksum: "a".repeat(64),
      version: 1,
      licenseName: "CC0-1.0",
      sourceAttribution: null,
      artist: {
        id: "00000000-0000-4000-8000-000000000002",
        name: "Test artist",
      },
      album: null,
      coverUrl: null,
      createdAt: "2026-01-01T00:00:00.000Z",
    };

    expect(searchTrackToPublicTrack(track)).not.toHaveProperty("type");
    expect(searchTrackToPublicTrack(track)).toMatchObject({
      id: track.id,
      title: track.title,
      artist: track.artist,
    });
  });
});
