import { describe, expect, it, vi } from "vitest";

import type { PublicTrack } from "../schemas/track";
import {
  MediaSessionController,
  type MediaActionDetails,
  type MediaActionName,
  type MediaSessionPort,
} from "./media-session";

const track: PublicTrack = {
  id: "00000000-0000-4000-8000-000000000001",
  title: "Test track",
  durationMs: 100_000,
  mimeType: "audio/wav",
  sizeBytes: 16_000,
  checksum: "a".repeat(64),
  version: 1,
  licenseName: "CC0-1.0",
  sourceAttribution: null,
  artist: {
    id: "00000000-0000-4000-8000-000000000002",
    name: "Test artist",
  },
  album: { id: "00000000-0000-4000-8000-000000000003", title: "Test album" },
  coverUrl: null,
  createdAt: "2026-01-01T00:00:00.000Z",
};

class FakeMediaSession implements MediaSessionPort {
  metadata: MediaMetadataInit[] = [];
  playbackStates: Array<"none" | "paused" | "playing"> = [];
  handlers = new Map<
    MediaActionName,
    ((details: MediaActionDetails) => void) | null
  >();

  updateMetadata(metadata: MediaMetadataInit): void {
    this.metadata.push(metadata);
  }

  setPlaybackState(state: "none" | "paused" | "playing"): void {
    this.playbackStates.push(state);
  }

  setActionHandler(
    action: MediaActionName,
    handler: ((details: MediaActionDetails) => void) | null,
  ): void {
    this.handlers.set(action, handler);
  }
}

describe("Media Session integration", () => {
  it("registers supported controls and publishes track/playback metadata", () => {
    const port = new FakeMediaSession();
    const actions = {
      play: vi.fn(),
      pause: vi.fn(),
      previous: vi.fn(),
      next: vi.fn(),
      seekBy: vi.fn(),
      seekTo: vi.fn(),
    };
    const controller = new MediaSessionController(port, actions);

    controller.update(track, true);
    controller.update(track, true);
    controller.update(track, false);

    expect(port.handlers.size).toBe(7);
    expect(port.metadata).toHaveLength(1);
    expect(port.metadata[0]).toMatchObject({
      title: "Test track",
      artist: "Test artist",
      album: "Test album",
    });
    expect(port.playbackStates).toEqual(["playing", "paused"]);

    port.handlers.get("play")?.({});
    port.handlers.get("previoustrack")?.({});
    port.handlers.get("nexttrack")?.({});
    port.handlers.get("seekbackward")?.({ seekOffset: 8 });
    port.handlers.get("seekforward")?.({});
    port.handlers.get("seekto")?.({ seekTime: 42 });

    expect(actions.play).toHaveBeenCalledOnce();
    expect(actions.previous).toHaveBeenCalledOnce();
    expect(actions.next).toHaveBeenCalledOnce();
    expect(actions.seekBy).toHaveBeenNthCalledWith(1, -8);
    expect(actions.seekBy).toHaveBeenNthCalledWith(2, 5);
    expect(actions.seekTo).toHaveBeenCalledWith(42);
  });

  it("keeps playback functional when Media Session is unavailable", () => {
    const actions = {
      play: vi.fn(),
      pause: vi.fn(),
      previous: vi.fn(),
      next: vi.fn(),
      seekBy: vi.fn(),
      seekTo: vi.fn(),
    };
    const controller = new MediaSessionController(null, actions);

    expect(() => controller.update(track, true)).not.toThrow();
    expect(actions.play).not.toHaveBeenCalled();
  });
});
