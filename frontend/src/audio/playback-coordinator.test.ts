import { describe, expect, it, vi } from "vitest";

import {
  getPlaybackCoordinator,
  type CoordinatedTransportAdapter,
} from "./playback-coordinator";

function mockAdapter(): CoordinatedTransportAdapter {
  return {
    pause: vi.fn(),
    togglePlayback: vi.fn(),
    seekBy: vi.fn(),
    changeVolumeBy: vi.fn(),
    toggleMute: vi.fn(),
    cycleRepeatMode: vi.fn(),
    nextTrack: vi.fn(),
    previousTrack: vi.fn(),
  };
}

describe("PlaybackCoordinator", () => {
  it("pauses other engines on activate and routes transport commands to the active source", () => {
    const coordinator = getPlaybackCoordinator();
    const catalog = mockAdapter();
    const audius = mockAdapter();
    const local = mockAdapter();

    const offCatalog = coordinator.register("catalog", catalog);
    const offAudius = coordinator.register("audius", audius);
    const offLocal = coordinator.register("local", local);

    try {
      coordinator.activate("audius");
      expect(coordinator.getActiveSource()).toBe("audius");
      expect(catalog.pause).toHaveBeenCalledTimes(1);
      expect(local.pause).toHaveBeenCalledTimes(1);
      expect(audius.pause).not.toHaveBeenCalled();

      coordinator.togglePlayback();
      coordinator.seekBy(10);
      coordinator.changeVolumeBy(-0.1);
      coordinator.toggleMute();
      expect(audius.togglePlayback).toHaveBeenCalledTimes(1);
      expect(audius.seekBy).toHaveBeenCalledWith(10);
      expect(audius.changeVolumeBy).toHaveBeenCalledWith(-0.1);
      expect(audius.toggleMute).toHaveBeenCalledTimes(1);
      expect(catalog.togglePlayback).not.toHaveBeenCalled();

      coordinator.activate("local");
      expect(audius.pause).toHaveBeenCalledTimes(1);
      coordinator.togglePlayback();
      expect(local.togglePlayback).toHaveBeenCalledTimes(1);

      coordinator.clearIfActive("local");
      expect(coordinator.getActiveSource()).toBeNull();
    } finally {
      offCatalog();
      offAudius();
      offLocal();
    }
  });
});
