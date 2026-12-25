import { resolve } from "node:path";
import { Readable } from "node:stream";
import { describe, expect, it } from "vitest";

import type { AudioStorage } from "./audio-storage.js";
import { LocalAudioStorage } from "./local-audio-storage.js";
import { createAudioStorage } from "./storage-factory.js";

describe("storage-factory", () => {
  it("returns LocalAudioStorage by default", () => {
    const storage = createAudioStorage({
      AUDIO_STORAGE_DIR: resolve(process.cwd(), ".data/audio-factory-test"),
      AUDIO_STORAGE_PROVIDER: "local",
    });
    expect(storage).toBeInstanceOf(LocalAudioStorage);
  });

  it("delegates to custom adapter when AUDIO_STORAGE_PROVIDER is s3", () => {
    const fakeAdapter: AudioStorage = {
      async write() {},
      async read() {
        return Readable.from([]);
      },
      async getMetadata() {
        return null;
      },
      async delete() {},
    };
    const storage = createAudioStorage(
      {
        AUDIO_STORAGE_DIR: "./.data/audio",
        AUDIO_STORAGE_PROVIDER: "s3",
      },
      () => fakeAdapter,
    );
    expect(storage).toBe(fakeAdapter);
  });

  it("fails explicitly when s3 provider is selected without an adapter", () => {
    expect(() => createAudioStorage({
      AUDIO_STORAGE_DIR: "./.data/audio",
      AUDIO_STORAGE_PROVIDER: "s3",
    })).toThrow(/AUDIO_STORAGE_PROVIDER=s3/);
  });
});
