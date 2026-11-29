import { randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { resolve } from "node:path";
import { Readable } from "node:stream";
import { afterEach, describe, expect, it } from "vitest";

import { LocalAudioStorage } from "./local-audio-storage.js";

const temporaryDirectories: string[] = [];

async function createStorage(): Promise<LocalAudioStorage> {
  const directory = await mkdtemp(resolve(tmpdir(), "soundvault-audio-test-"));
  temporaryDirectories.push(directory);
  return new LocalAudioStorage(directory);
}

afterEach(async () => {
  await Promise.all(temporaryDirectories.splice(0).map((directory) => (
    rm(directory, { recursive: true, force: true })
  )));
});

describe("LocalAudioStorage", () => {
  it("writes private audio with metadata and supports bounded reads", async () => {
    const storage = await createStorage();
    const bytes = Buffer.from("RIFF-test-audio");

    await storage.write("test/sample.wav", Readable.from([bytes]), "audio/wav");

    const metadata = await storage.getMetadata("test/sample.wav");
    expect(metadata).toEqual({
      sizeBytes: BigInt(bytes.byteLength),
      mimeType: "audio/wav",
    });

    const range = await storage.read("test/sample.wav", { start: 5, end: 9 });
    const chunks: Buffer[] = [];
    for await (const chunk of range) {
      chunks.push(Buffer.from(chunk));
    }
    expect(Buffer.concat(chunks)).toEqual(bytes.subarray(5, 10));

    await storage.delete("test/sample.wav");
    await expect(storage.getMetadata("test/sample.wav")).resolves.toBeNull();
  });

  it("rejects path traversal and unsupported MIME types", async () => {
    const storage = await createStorage();

    await expect(
      storage.write("../outside", Readable.from([Buffer.from("x")]), "audio/wav"),
    ).rejects.toThrow("Invalid audio storage key.");
    await expect(
      storage.write(`test/${randomUUID()}`, Readable.from([Buffer.from("x")]), "text/plain"),
    ).rejects.toThrow("Unsupported audio MIME type.");
  });

  it("refuses a configured root inside a web public directory", () => {
    const publicRoot = resolve(process.cwd(), "public", "private-audio");
    expect(() => new LocalAudioStorage(publicRoot)).toThrow(
      "Audio storage must be outside public directories.",
    );
  });
});
