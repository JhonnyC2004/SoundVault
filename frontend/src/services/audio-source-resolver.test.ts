import { describe, expect, it, vi } from "vitest";

import type { PublicTrack } from "../schemas/track";
import { AudioSourceResolver } from "./audio-source-resolver";

const track: PublicTrack = {
  id: "00000000-0000-4000-8000-000000000201",
  title: "Offline source",
  durationMs: 1200,
  mimeType: "audio/wav",
  sizeBytes: 4,
  checksum: "a".repeat(64),
  version: 1,
  licenseName: "CC0-1.0",
  sourceAttribution: null,
  artist: {
    id: "00000000-0000-4000-8000-000000000202",
    name: "Test artist",
  },
  album: null,
  coverUrl: null,
  createdAt: "2026-01-01T00:00:00.000Z",
};

describe("AudioSourceResolver", () => {
  it("uses a verified cached Blob while offline and releases its object URL", async () => {
    const blob = new Blob(["data"], { type: track.mimeType });
    const offlineStorage = {
      getVerifiedAudio: vi.fn(async () => blob),
      getTrackSnapshot: vi.fn(async () => track),
    };
    const revokeObjectUrl = vi.fn();
    const resolver = new AudioSourceResolver(
      "https://api.example/api",
      offlineStorage,
      () => false,
      () => "blob:soundvault-offline",
      revokeObjectUrl,
    );

    const source = await resolver.resolve(track);

    expect(source).toMatchObject({
      url: "blob:soundvault-offline",
      kind: "offline",
    });
    expect(offlineStorage.getVerifiedAudio).toHaveBeenCalledWith(track.id);
    source.release?.();
    expect(revokeObjectUrl).toHaveBeenCalledWith("blob:soundvault-offline");
  });

  it("fails clearly instead of resolving an unavailable track to the network while offline", async () => {
    const resolver = new AudioSourceResolver(
      "https://api.example/api",
      {
        getVerifiedAudio: async () => null,
        getTrackSnapshot: async () => null,
      },
      () => false,
    );

    await expect(resolver.resolve(track)).rejects.toMatchObject({
      name: "OfflineStorageError",
      code: "OFFLINE_TRACK_UNAVAILABLE",
    });
  });

  it("uses the authorized stream URL when online", async () => {
    const getVerifiedAudio = vi.fn(async () => null);
    const resolver = new AudioSourceResolver(
      "https://api.example/api/",
      {
        getVerifiedAudio,
        getTrackSnapshot: async () => null,
      },
      () => true,
    );

    await expect(resolver.resolve(track)).resolves.toEqual({
      url: `https://api.example/api/tracks/${track.id}/stream`,
      kind: "network",
    });
    expect(getVerifiedAudio).not.toHaveBeenCalled();
  });

});
