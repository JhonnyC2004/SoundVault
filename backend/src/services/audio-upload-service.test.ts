import { randomUUID } from "node:crypto";
import { mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Readable } from "node:stream";
import { afterEach, describe, expect, it, vi } from "vitest";

import { env } from "../config/env.js";
import type {
  AudioByteRange,
  AudioStorage,
  AudioStorageMetadata,
} from "../storage/audio-storage.js";
import type { UploadedAudio } from "../types/uploaded-audio.js";
import { AudioUploadService } from "./audio-upload-service.js";

const temporaryDirectories: string[] = [];

function waveFile(): Buffer {
  const sampleRate = 8_000;
  const dataLength = sampleRate * 2;
  const wav = Buffer.alloc(44 + dataLength);
  wav.write("RIFF", 0);
  wav.writeUInt32LE(36 + dataLength, 4);
  wav.write("WAVE", 8);
  wav.write("fmt ", 12);
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20);
  wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(sampleRate, 24);
  wav.writeUInt32LE(sampleRate * 2, 28);
  wav.writeUInt16LE(2, 32);
  wav.writeUInt16LE(16, 34);
  wav.write("data", 36);
  wav.writeUInt32LE(dataLength, 40);
  return wav;
}

class InMemoryAudioStorage implements AudioStorage {
  readonly objects = new Map<string, { bytes: Buffer; mimeType: string }>();

  async write(storageKey: string, source: Readable, mimeType: string): Promise<void> {
    const chunks: Buffer[] = [];
    for await (const chunk of source) {
      chunks.push(Buffer.from(chunk));
    }
    this.objects.set(storageKey, {
      bytes: Buffer.concat(chunks),
      mimeType,
    });
  }

  async read(storageKey: string, range?: AudioByteRange): Promise<Readable> {
    const stored = this.objects.get(storageKey);
    if (!stored) {
      throw new Error("Missing test audio.");
    }
    const bytes = range
      ? stored.bytes.subarray(range.start, range.end + 1)
      : stored.bytes;
    return Readable.from([bytes]);
  }

  async getMetadata(storageKey: string): Promise<AudioStorageMetadata | null> {
    const stored = this.objects.get(storageKey);
    return stored
      ? { sizeBytes: BigInt(stored.bytes.byteLength), mimeType: stored.mimeType }
      : null;
  }

  async delete(storageKey: string): Promise<void> {
    this.objects.delete(storageKey);
  }
}

async function createUpload(): Promise<UploadedAudio> {
  const temporaryDirectory = await mkdtemp(join(tmpdir(), "soundvault-upload-test-"));
  temporaryDirectories.push(temporaryDirectory);
  const temporaryPath = join(temporaryDirectory, "upload");
  await writeFile(temporaryPath, waveFile());
  return {
    temporaryDirectory,
    temporaryPath,
    metadata: {
      title: "Test audio",
      artistName: "Test artist",
      rightsConfirmed: "true",
    },
  };
}

afterEach(async () => {
  await Promise.all(temporaryDirectories.splice(0).map((directory) => (
    rm(directory, { recursive: true, force: true })
  )));
});

describe("AudioUploadService", () => {
  it("deletes private bytes and temporary files when the database write fails", async () => {
    const upload = await createUpload();
    const storage = new InMemoryAudioStorage();
    const repository = {
      createUploadedTrack: vi.fn(async () => {
        throw new Error("database unavailable");
      }),
    };
    const service = new AudioUploadService(repository, storage, {
      ...env,
      UPLOAD_MAX_BYTES: 50_000,
      UPLOAD_MAX_DURATION_SECONDS: 10,
    });

    await expect(service.create(
      "00000000-0000-4000-8000-000000000001",
      upload,
    )).rejects.toThrow("database unavailable");
    expect(storage.objects.size).toBe(0);
    await expect(stat(upload.temporaryDirectory)).rejects.toMatchObject({ code: "ENOENT" });
  });

  it("rejects unrecognized audio content and removes the temporary upload", async () => {
    const temporaryDirectory = await mkdtemp(join(tmpdir(), "soundvault-upload-invalid-"));
    temporaryDirectories.push(temporaryDirectory);
    const temporaryPath = join(temporaryDirectory, "upload");
    await writeFile(temporaryPath, Buffer.from("plain text"));
    const service = new AudioUploadService(
      { createUploadedTrack: vi.fn() },
      new InMemoryAudioStorage(),
      { ...env, UPLOAD_MAX_BYTES: 50_000 },
    );

    await expect(service.create(
      randomUUID(),
      {
        temporaryDirectory,
        temporaryPath,
        metadata: {
          rightsConfirmed: "true",
          title: "Not audio",
          artistName: "Test",
        },
      },
    )).rejects.toMatchObject({
      statusCode: 415,
      code: "UNSUPPORTED_MEDIA_TYPE",
    });
    await expect(readFile(temporaryPath)).rejects.toMatchObject({ code: "ENOENT" });
  });
});
