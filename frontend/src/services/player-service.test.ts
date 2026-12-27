import { describe, expect, it, vi } from "vitest";

import { AudioEngine, type AudioElementLike } from "../audio/audio-engine";
import type { PlayerStateRecord } from "../schemas/offline";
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
  loadCount = 0;

  async play(): Promise<void> {
    this.paused = false;
    this.dispatchEvent(new Event("playing"));
  }

  pause(): void {
    this.paused = true;
    this.dispatchEvent(new Event("pause"));
  }

  load(): void {
    this.loadCount += 1;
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
    expect(player.getSnapshot().historyRevision).toBe(1);

    const unsubscribe = player.subscribe(() => undefined);
    unsubscribe();
    const loadsBeforeRouteChange = audio.loadCount;
    expect(player.getSnapshot().track?.id).toBe(firstTrack.id);
    expect(player.getSnapshot().isPlaying).toBe(true);

    await player.play(firstTrack);
    expect(audio.loadCount).toBe(loadsBeforeRouteChange);
    expect(recordHistory).toHaveBeenCalledTimes(1);
    expect(player.getSnapshot().historyRevision).toBe(1);

    audio.dispatchEvent(new Event("ended"));
    await player.play(firstTrack);
    expect(recordHistory).toHaveBeenCalledTimes(2);
    expect(player.getSnapshot().historyRevision).toBe(2);

    await player.play(secondTrack);
    expect(player.getSnapshot().track?.id).toBe(secondTrack.id);
    expect(recordHistory).toHaveBeenCalledTimes(3);
    expect(player.getSnapshot().historyRevision).toBe(3);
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
    expect(player.getSnapshot().historyRevision).toBe(0);
  });

  it("plays each shuffled queue entry once and avoids repeating the last track", async () => {
    const audio = new FakeAudio();
    const player = new PlayerService(
      new AudioEngine(() => audio),
      new AudioSourceResolver("https://api.example/api"),
      async () => undefined,
      () => 0,
    );
    const thirdTrack: PublicTrack = {
      ...secondTrack,
      id: "00000000-0000-4000-8000-000000000004",
      title: "Third track",
    };

    await player.play(firstTrack);
    player.addToQueue(secondTrack);
    player.addToQueue(thirdTrack);
    player.setShuffle(true);
    player.setRepeatMode("all");

    const cycle = [player.getSnapshot().track?.id];
    audio.dispatchEvent(new Event("ended"));
    cycle.push(player.getSnapshot().track?.id);
    audio.dispatchEvent(new Event("ended"));
    cycle.push(player.getSnapshot().track?.id);

    expect(new Set(cycle)).toEqual(new Set([
      firstTrack.id,
      secondTrack.id,
      thirdTrack.id,
    ]));
    const completedTrackId = player.getSnapshot().track?.id;
    audio.dispatchEvent(new Event("ended"));
    expect(player.getSnapshot().track?.id).not.toBe(completedTrackId);
  });

  it("applies repeat one and repeat off when a track ends", async () => {
    const oneAudio = new FakeAudio();
    const onePlayer = new PlayerService(
      new AudioEngine(() => oneAudio),
      new AudioSourceResolver("https://api.example/api"),
      async () => undefined,
    );
    await onePlayer.play(firstTrack);
    onePlayer.setRepeatMode("one");
    oneAudio.dispatchEvent(new Event("ended"));

    expect(onePlayer.getSnapshot()).toMatchObject({
      track: firstTrack,
      isPlaying: true,
      ended: false,
    });
    expect(oneAudio.loadCount).toBe(1);

    const offAudio = new FakeAudio();
    const offPlayer = new PlayerService(
      new AudioEngine(() => offAudio),
      new AudioSourceResolver("https://api.example/api"),
      async () => undefined,
    );
    await offPlayer.play(firstTrack);
    const secondEntry = offPlayer.addToQueue(secondTrack);
    await offPlayer.playEntry(secondEntry.entryId);
    offAudio.dispatchEvent(new Event("ended"));

    expect(offPlayer.getSnapshot()).toMatchObject({
      track: secondTrack,
      isPlaying: false,
      ended: true,
    });
  });

  it("keeps completed shuffle entries out when adding a track mid-cycle", async () => {
    const audio = new FakeAudio();
    const player = new PlayerService(
      new AudioEngine(() => audio),
      new AudioSourceResolver("https://api.example/api"),
      async () => undefined,
      () => 0,
    );
    const thirdTrack: PublicTrack = {
      ...secondTrack,
      id: "00000000-0000-4000-8000-000000000004",
      title: "Third track",
    };

    await player.play(firstTrack);
    player.addToQueue(secondTrack);
    player.setShuffle(true);
    audio.dispatchEvent(new Event("ended"));
    expect(player.getSnapshot().track?.id).toBe(secondTrack.id);

    player.addToQueue(thirdTrack);
    audio.dispatchEvent(new Event("ended"));
    expect(player.getSnapshot().track?.id).toBe(thirdTrack.id);
  });

  it("reorders and removes queue entries without losing the selected next entry", async () => {
    const audio = new FakeAudio();
    const player = new PlayerService(
      new AudioEngine(() => audio),
      new AudioSourceResolver("https://api.example/api"),
      async () => undefined,
    );

    await player.play(firstTrack);
    const secondEntry = player.addToQueue(secondTrack);
    const thirdTrack: PublicTrack = {
      ...secondTrack,
      id: "00000000-0000-4000-8000-000000000004",
      title: "Third track",
    };
    const thirdEntry = player.addToQueue(thirdTrack);
    player.moveQueueEntry(thirdEntry.entryId, 1);
    await player.removeFromQueue(player.getSnapshot().currentEntryId ?? "");

    expect(player.getSnapshot().queue.map(({ entryId }) => entryId)).toEqual([
      thirdEntry.entryId,
      secondEntry.entryId,
    ]);
    expect(player.getSnapshot().currentEntryId).toBe(thirdEntry.entryId);
    expect(player.getSnapshot().track?.id).toBe(thirdTrack.id);
  });

  it("restores queue, current position and playback preferences without auto-playing", async () => {
    const audio = new FakeAudio();
    const savedState: PlayerStateRecord = {
      id: "current",
      queueEntries: [
        {
          entryId: "00000000-0000-4000-8000-000000000011",
          trackId: firstTrack.id,
        },
        {
          entryId: "00000000-0000-4000-8000-000000000012",
          trackId: secondTrack.id,
        },
      ],
      currentEntryId: "00000000-0000-4000-8000-000000000012",
      positionMs: 25_000,
      volume: 0.4,
      shuffle: true,
      repeatMode: "all",
      updatedAt: "2026-01-01T00:00:00.000Z",
    };
    const persistence = {
      getPlayerState: vi.fn(async () => savedState),
      savePlayerState: vi.fn(async () => undefined),
      getTrackSnapshot: vi.fn(async (trackId: string) => (
        trackId === firstTrack.id ? firstTrack
          : trackId === secondTrack.id ? secondTrack
            : null
      )),
    };
    const player = new PlayerService(
      new AudioEngine(() => audio),
      new AudioSourceResolver("https://api.example/api"),
      async () => undefined,
      Math.random,
      null,
      persistence,
    );

    await player.initialize();

    expect(player.getSnapshot()).toMatchObject({
      queue: [
        { entryId: savedState.queueEntries[0]?.entryId, track: firstTrack },
        { entryId: savedState.queueEntries[1]?.entryId, track: secondTrack },
      ],
      currentEntryId: savedState.currentEntryId,
      track: secondTrack,
      currentTime: 25,
      volume: 0.4,
      shuffle: true,
      repeatMode: "all",
      isRestoring: false,
      isPlaying: false,
    });
    expect(audio.currentTime).toBe(25);
    expect(audio.paused).toBe(true);
  });

  it("falls back to verified cached audio when an online stream fails", async () => {
    class NetworkFailingAudio extends FakeAudio {
      override async play(): Promise<void> {
        if (this.src.startsWith("https://")) {
          throw new TypeError("network unavailable");
        }
        await super.play();
      }
    }

    const audio = new NetworkFailingAudio();
    const resolver = new AudioSourceResolver(
      "https://api.example/api",
      {
        getVerifiedAudio: async () => new Blob(["verified audio"], { type: "audio/wav" }),
        getTrackSnapshot: async () => firstTrack,
      },
      () => true,
      () => "blob:verified-offline-audio",
    );
    const player = new PlayerService(
      new AudioEngine(() => audio),
      resolver,
      async () => undefined,
    );

    await player.play(firstTrack);

    expect(player.getSnapshot()).toMatchObject({
      track: firstTrack,
      sourceKind: "offline",
      isPlaying: true,
      error: null,
    });
    expect(audio.src).toBe("blob:verified-offline-audio");
    expect(audio.loadCount).toBe(2);
  });

  it("restores verified queue entries and reports unavailable entries without breaking offline startup", async () => {
    const audio = new FakeAudio();
    const state: PlayerStateRecord = {
      id: "current",
      queueEntries: [
        {
          entryId: "00000000-0000-4000-8000-000000000021",
          trackId: firstTrack.id,
        },
        {
          entryId: "00000000-0000-4000-8000-000000000022",
          trackId: secondTrack.id,
        },
      ],
      currentEntryId: "00000000-0000-4000-8000-000000000021",
      positionMs: 15_000,
      volume: 0.8,
      shuffle: false,
      repeatMode: "off",
      updatedAt: "2026-01-01T00:00:00.000Z",
    };
    const resolver = new AudioSourceResolver(
      "https://api.example/api",
      {
        getVerifiedAudio: async () => new Blob(["verified audio"], { type: "audio/wav" }),
        getTrackSnapshot: async (trackId) => trackId === firstTrack.id ? firstTrack : null,
      },
      () => false,
      () => "blob:restored-offline-audio",
    );
    const trackLoader = vi.fn(async () => {
      throw new TypeError("network unavailable");
    });
    const player = new PlayerService(
      new AudioEngine(() => audio),
      resolver,
      async () => undefined,
      Math.random,
      null,
      {
        getPlayerState: async () => state,
        savePlayerState: async () => undefined,
        getTrackSnapshot: async (trackId) => trackId === firstTrack.id ? firstTrack : null,
      },
      trackLoader,
    );

    await player.initialize();

    expect(player.getSnapshot()).toMatchObject({
      queue: [{ entryId: state.queueEntries[0]?.entryId, track: firstTrack }],
      currentEntryId: state.currentEntryId,
      sourceKind: "offline",
      storageError: "RESTORE_TRACKS_UNAVAILABLE",
      isPlaying: false,
    });
    expect(trackLoader).not.toHaveBeenCalled();
    expect(audio.currentTime).toBe(15);
  });

  it("clears queue, pauses playback, and resets track state", async () => {
    const audio = new FakeAudio();
    const engine = new AudioEngine(() => audio);
    const player = new PlayerService(
      engine,
      new AudioSourceResolver("https://api.example/api"),
      async () => undefined,
    );

    await player.setQueue([firstTrack, secondTrack], 0);
    expect(player.getSnapshot().queue).toHaveLength(2);
    expect(player.getSnapshot().isPlaying).toBe(true);

    player.clearQueue();
    expect(player.getSnapshot()).toMatchObject({
      queue: [],
      currentEntryId: null,
      track: null,
      sourceKind: null,
      currentTime: 0,
      duration: 0,
      isPlaying: false,
      isLoading: false,
      error: null,
    });
    expect(audio.paused).toBe(true);
  });
});
