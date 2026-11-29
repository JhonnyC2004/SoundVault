import { describe, expect, it, vi } from "vitest";

import { AudioEngine, type AudioElementLike } from "../audio/audio-engine";
import type { PublicTrack } from "../schemas/track";
import { AudioSourceResolver } from "./audio-source-resolver";
import { PlayerService } from "./player-service";

class FakeAudio extends EventTarget implements AudioElementLike {
  currentTime = 0;
  duration = 100;
  paused = true;
  volume = 1;
  src = "";
  crossOrigin: string | null = null;

  async play(): Promise<void> {
    this.paused = false;
    this.dispatchEvent(new Event("playing"));
  }

  pause(): void {
    this.paused = true;
    this.dispatchEvent(new Event("pause"));
  }

  load(): void {
    this.dispatchEvent(new Event("loadedmetadata"));
  }
}

const firstTrack: PublicTrack = {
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
  album: null,
  coverUrl: null,
  createdAt: "2026-01-01T00:00:00.000Z",
};

const secondTrack: PublicTrack = {
  ...firstTrack,
  id: "00000000-0000-4000-8000-000000000003",
  title: "Second track",
};

describe("PlayerService", () => {
  it("preserves playback state across subscriptions and records each new track start", async () => {
    const audio = new FakeAudio();
    const engine = new AudioEngine(() => audio);
    const recordHistory = vi.fn(async () => undefined);
    const player = new PlayerService(
      engine,
      new AudioSourceResolver("https://api.example/api"),
      recordHistory,
    );

    await player.play(firstTrack);
    expect(audio.src).toBe(
      "https://api.example/api/tracks/00000000-0000-4000-8000-000000000001/stream",
    );
    expect(player.getSnapshot()).toMatchObject({
      track: firstTrack,
      isPlaying: true,
    });
    expect(recordHistory).toHaveBeenCalledTimes(1);

    const unsubscribe = player.subscribe(() => undefined);
    unsubscribe();
    expect(player.getSnapshot().track?.id).toBe(firstTrack.id);
    expect(player.getSnapshot().isPlaying).toBe(true);

    await player.play(firstTrack);
    expect(recordHistory).toHaveBeenCalledTimes(1);

    audio.dispatchEvent(new Event("ended"));
    await player.play(firstTrack);
    expect(recordHistory).toHaveBeenCalledTimes(2);

    await player.play(secondTrack);
    expect(player.getSnapshot().track?.id).toBe(secondTrack.id);
    expect(recordHistory).toHaveBeenCalledTimes(3);
  });

  it("surfaces history failures without stopping successful playback", async () => {
    const audio = new FakeAudio();
    const engine = new AudioEngine(() => audio);
    const recordHistory = vi.fn(async () => {
      throw new Error("offline");
    });
    const player = new PlayerService(
      engine,
      new AudioSourceResolver("https://api.example/api"),
      recordHistory,
    );

    await player.play(firstTrack);
    expect(player.getSnapshot().isPlaying).toBe(true);
    expect(player.getSnapshot().historyError).toBe("HISTORY_RECORD_FAILED");
  });
});
