import { describe, expect, it } from "vitest";

import { AudioEngine, type AudioElementLike } from "./audio-engine";

class FakeAudio extends EventTarget implements AudioElementLike {
  currentTime = 0;
  duration = 10;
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

describe("AudioEngine", () => {
  it("loads a credentialed source and reports playback, seek and volume state", async () => {
    const audio = new FakeAudio();
    const engine = new AudioEngine(() => audio);
    const states: ReturnType<AudioEngine["getSnapshot"]>[] = [];
    engine.subscribe((state) => states.push(state));

    engine.load("https://api.example/api/tracks/track-id/stream");
    expect(audio.crossOrigin).toBe("use-credentials");
    expect(audio.loadCount).toBe(1);
    expect(engine.getSnapshot()).toMatchObject({
      duration: 10,
      isLoading: false,
    });

    await engine.play();
    expect(engine.getSnapshot().isPlaying).toBe(true);

    engine.seek(12);
    expect(audio.currentTime).toBe(10);
    engine.setVolume(0.35);
    expect(audio.volume).toBe(0.35);

    engine.pause();
    expect(engine.getSnapshot().isPlaying).toBe(false);
    expect(states.length).toBeGreaterThan(0);
  });

  it("rejects invalid seek and volume values", () => {
    const engine = new AudioEngine(() => new FakeAudio());
    expect(() => engine.seek(Number.NaN)).toThrow(RangeError);
    expect(() => engine.seek(-1)).toThrow(RangeError);
    expect(() => engine.setVolume(1.1)).toThrow(RangeError);
  });
});
