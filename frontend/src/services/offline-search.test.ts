import { describe, expect, it } from "vitest";

import type { OfflineTrackRecord } from "../schemas/offline";
import { searchOfflineTracks } from "./offline-search";

const completed: OfflineTrackRecord = {
  trackId: "00000000-0000-4000-8000-000000000301",
  track: {
    id: "00000000-0000-4000-8000-000000000301",
    title: "Offline Sunrise",
    durationMs: 1200,
    mimeType: "audio/wav",
    sizeBytes: 16,
    checksum: "a".repeat(64),
    version: 1,
    licenseName: "CC0-1.0",
    sourceAttribution: null,
    artist: {
      id: "00000000-0000-4000-8000-000000000302",
      name: "Test artist",
    },
    album: null,
    coverUrl: null,
    createdAt: "2026-01-01T00:00:00.000Z",
  },
  title: "Offline Sunrise",
  artistName: "Test artist",
  durationMs: 1200,
  mimeType: "audio/wav",
  sizeBytes: 16,
  checksum: "a".repeat(64),
  version: 1,
  downloadState: "completed",
  audioCacheKey: "https://app.example/__soundvault_offline/audio/track",
  bytesReceived: 16,
  updatedAt: "2026-01-01T00:00:00.000Z",
};

describe("searchOfflineTracks", () => {
  it("searches only completed local tracks and supports the track filter", () => {
    const failed: OfflineTrackRecord = { ...completed, downloadState: "error" };

    expect(searchOfflineTracks([completed, failed], "sun", "all").items)
      .toMatchObject([{ type: "track", id: completed.trackId, title: "Offline Sunrise" }]);
    expect(searchOfflineTracks([completed], "sun", "tracks").items).toHaveLength(1);
    expect(searchOfflineTracks([completed], "sun", "artists").items).toEqual([]);
    expect(searchOfflineTracks([completed], "x", "all").items).toEqual([]);
  });
});
