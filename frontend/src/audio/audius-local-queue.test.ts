import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { AudiusTrackItem } from "../schemas/audius";
import { AudiusPlayerService } from "./audius-player";
import { LocalFilePlayerService, type LocalAudioTrack } from "./local-file-player";

vi.mock("../services/audius-service", () => ({
  getAudiusService: () => ({
    streamUrl: (id: string) => `https://api.example/audius/tracks/${id}/stream`,
    downloadUrl: (id: string) => `https://api.example/audius/tracks/${id}/download`,
  }),
}));

class FakeAudioElement extends EventTarget {
  src = "";
  crossOrigin: string | null = null;
  volume = 1;
  currentTime = 0;
  duration = 120;
  paused = true;

  load(): void {
    this.dispatchEvent(new Event("loadedmetadata"));
  }

  async play(): Promise<void> {
    this.paused = false;
    this.dispatchEvent(new Event("playing"));
  }

  pause(): void {
    this.paused = true;
    this.dispatchEvent(new Event("pause"));
  }
}

function makeAudiusTrack(id: string, title: string): AudiusTrackItem {
  return {
    id,
    title,
    artist: "Artista Audius",
    artworkUrl: null,
    durationSeconds: 180,
    genre: "Ambient",
    isDownloadable: false,
    permalink: null,
  };
}

function makeLocalTrack(id: string, title: string): LocalAudioTrack {
  return {
    id,
    fileName: `${title}.mp3`,
    title,
    artist: "Artista Local",
    sizeBytes: 1024,
    mimeType: "audio/mpeg",
    url: `blob:audio-${id}`,
    coverUrl: `blob:cover-${id}`,
  };
}

describe("AudiusPlayerService queue editing", () => {
  beforeEach(() => {
    vi.stubGlobal("Audio", FakeAudioElement);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("supports adding without duplicates, reordering, removing, and clearing", () => {
    const player = new AudiusPlayerService();
    const a = makeAudiusTrack("a", "Alfa");
    const b = makeAudiusTrack("b", "Beta");
    const c = makeAudiusTrack("c", "Gamma");

    expect(player.addToQueue(a)).toBe(true);
    expect(player.addToQueue(a)).toBe(false);
    expect(player.addToQueue(b)).toBe(true);
    expect(player.addToQueue(c)).toBe(true);
    expect(player.getSnapshot().queue.map((item) => item.id)).toEqual(["a", "b", "c"]);

    // Start playing second track (index 1: Beta).
    player.playFromQueue(player.getSnapshot().queue, 1);
    expect(player.getSnapshot().currentIndex).toBe(1);
    expect(player.getSnapshot().track?.id).toBe("b");

    // Reorder Gamma above Beta -> [Alfa, Gamma, Beta], currentIndex should follow Beta (index 2).
    player.moveQueueEntry(2, 1);
    expect(player.getSnapshot().queue.map((item) => item.id)).toEqual(["a", "c", "b"]);
    expect(player.getSnapshot().currentIndex).toBe(2);

    // Remove non-current track before current (Alfa) -> [Gamma, Beta], currentIndex becomes 1.
    player.removeFromQueue("a");
    expect(player.getSnapshot().queue.map((item) => item.id)).toEqual(["c", "b"]);
    expect(player.getSnapshot().currentIndex).toBe(1);
    expect(player.getSnapshot().track?.id).toBe("b");

    // Remove current track (Beta) -> stops playback and clears current track.
    player.removeFromQueue("b");
    expect(player.getSnapshot().queue.map((item) => item.id)).toEqual(["c"]);
    expect(player.getSnapshot().track).toBeNull();
    expect(player.getSnapshot().currentIndex).toBe(-1);

    // Clear queue empties queue and stays stopped.
    player.clearQueue();
    expect(player.getSnapshot().queue).toEqual([]);
    expect(player.getSnapshot().track).toBeNull();
  });
});

describe("LocalFilePlayerService queue editing", () => {
  const revokedUrls: string[] = [];

  beforeEach(() => {
    revokedUrls.length = 0;
    vi.stubGlobal("Audio", FakeAudioElement);
    vi.spyOn(URL, "revokeObjectURL").mockImplementation((url) => {
      revokedUrls.push(String(url));
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("revokes object URLs only for the removed track and stops if active", () => {
    const player = new LocalFilePlayerService();
    const a = makeLocalTrack("a", "Uno");
    const b = makeLocalTrack("b", "Dos");
    const c = makeLocalTrack("c", "Tres");

    player.addTracks([a, b, c], new Map(), (name) => name);
    player.playTrack(b);

    // Reorder Tres to index 0 -> [Tres, Uno, Dos]
    player.moveTrack(2, 0);
    expect(player.getSnapshot().tracks.map((item) => item.id)).toEqual(["c", "a", "b"]);
    expect(player.getSnapshot().activeTrackId).toBe("b");

    // Remove inactive track (Uno) -> revokes only Uno's URLs.
    player.removeTrack("a");
    expect(revokedUrls).toEqual(["blob:audio-a", "blob:cover-a"]);
    expect(player.getSnapshot().tracks.map((item) => item.id)).toEqual(["c", "b"]);
    expect(player.getSnapshot().activeTrackId).toBe("b");

    // Remove active track (Dos) -> revokes Dos's URLs and stops playback.
    player.removeTrack("b");
    expect(revokedUrls).toEqual([
      "blob:audio-a",
      "blob:cover-a",
      "blob:audio-b",
      "blob:cover-b",
    ]);
    expect(player.getSnapshot().tracks.map((item) => item.id)).toEqual(["c"]);
    expect(player.getSnapshot().activeTrackId).toBeNull();
    expect(player.getSnapshot().track).toBeNull();

    // clearQueue delegates to clearAll and revokes remaining URLs.
    player.clearQueue();
    expect(revokedUrls).toEqual([
      "blob:audio-a",
      "blob:cover-a",
      "blob:audio-b",
      "blob:cover-b",
      "blob:audio-c",
      "blob:cover-c",
    ]);
    expect(player.getSnapshot().tracks).toEqual([]);
  });
});
