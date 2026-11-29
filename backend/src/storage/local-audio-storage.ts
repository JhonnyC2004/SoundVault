import { randomUUID } from "node:crypto";
import {
  createReadStream,
  createWriteStream,
} from "node:fs";
import {
  mkdir,
  readFile,
  realpath,
  rename,
  rm,
  stat,
  writeFile,
} from "node:fs/promises";
import { dirname, isAbsolute, relative, resolve, sep } from "node:path";
import type { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { z } from "zod";

import type {
  AudioByteRange,
  AudioStorage,
  AudioStorageMetadata,
} from "./audio-storage.js";

const AllowedMimeTypeSchema = z.enum([
  "audio/mpeg",
  "audio/mp4",
  "audio/ogg",
  "audio/wav",
  "audio/flac",
]);

const MetadataFileSchema = z.object({
  mimeType: AllowedMimeTypeSchema,
}).strict();

function isWithinDirectory(parent: string, candidate: string): boolean {
  const pathFromParent = relative(parent, candidate);
  return pathFromParent === ""
    || (!pathFromParent.startsWith(`..${sep}`)
      && pathFromParent !== ".."
      && !isAbsolute(pathFromParent));
}

export class LocalAudioStorage implements AudioStorage {
  private readonly rootDirectory: string;

  constructor(rootDirectory: string) {
    this.rootDirectory = resolve(rootDirectory);

    const publicDirectories = [
      resolve(process.cwd(), "public"),
      resolve(process.cwd(), "frontend", "public"),
      resolve(process.cwd(), "..", "frontend", "public"),
    ];

    if (publicDirectories.some((directory) => isWithinDirectory(directory, this.rootDirectory))) {
      throw new Error("Audio storage must be outside public directories.");
    }
  }

  async write(storageKey: string, source: Readable, mimeType: string): Promise<void> {
    const parsedMimeType = AllowedMimeTypeSchema.safeParse(mimeType);
    if (!parsedMimeType.success) {
      throw new TypeError("Unsupported audio MIME type.");
    }

    const filePath = this.resolveStorageKey(storageKey);
    await this.ensureSafeParent(filePath);

    const metadataPath = `${filePath}.meta`;
    const temporarySuffix = `.tmp-${randomUUID()}`;
    const temporaryFilePath = `${filePath}${temporarySuffix}`;
    const temporaryMetadataPath = `${metadataPath}${temporarySuffix}`;
    let fileRenamed = false;

    try {
      await pipeline(source, createWriteStream(temporaryFilePath, { flags: "wx" }));
      await writeFile(
        temporaryMetadataPath,
        JSON.stringify({ mimeType: parsedMimeType.data }),
        { flag: "wx" },
      );
      await rename(temporaryFilePath, filePath);
      fileRenamed = true;
      await rename(temporaryMetadataPath, metadataPath);
    } catch (error: unknown) {
      await Promise.all([
        rm(temporaryFilePath, { force: true }),
        rm(temporaryMetadataPath, { force: true }),
      ]);
      if (fileRenamed) {
        await rm(filePath, { force: true });
        await rm(metadataPath, { force: true });
      }
      throw error;
    }
  }

  async read(storageKey: string, range?: AudioByteRange): Promise<Readable> {
    const filePath = this.resolveStorageKey(storageKey);
    await this.ensureSafeParent(filePath);
    const metadata = await this.getMetadata(storageKey);
    if (!metadata) {
      throw new Error("Audio object does not exist.");
    }

    if (range) {
      const size = Number(metadata.sizeBytes);
      if (
        !Number.isSafeInteger(range.start)
        || !Number.isSafeInteger(range.end)
        || range.start < 0
        || range.end < range.start
        || range.end >= size
      ) {
        throw new RangeError("Audio byte range is invalid.");
      }

      return createReadStream(filePath, { start: range.start, end: range.end });
    }

    return createReadStream(filePath);
  }

  async getMetadata(storageKey: string): Promise<AudioStorageMetadata | null> {
    const filePath = this.resolveStorageKey(storageKey);
    await this.ensureSafeParent(filePath);

    let fileStat: Awaited<ReturnType<typeof stat>>;
    try {
      fileStat = await stat(filePath, { bigint: true });
    } catch (error: unknown) {
      if (error instanceof Error && "code" in error && error.code === "ENOENT") {
        return null;
      }
      throw error;
    }

    const metadataFile = await readFile(`${filePath}.meta`, "utf8");
    const parsedMetadata = MetadataFileSchema.parse(JSON.parse(metadataFile) as unknown);
    return {
      sizeBytes: fileStat.size,
      mimeType: parsedMetadata.mimeType,
    };
  }

  async delete(storageKey: string): Promise<void> {
    const filePath = this.resolveStorageKey(storageKey);
    await this.ensureSafeParent(filePath);
    await Promise.all([
      rm(filePath, { force: true }),
      rm(`${filePath}.meta`, { force: true }),
    ]);
  }

  private resolveStorageKey(storageKey: string): string {
    const segments = storageKey.split("/");
    const isSafe = storageKey.length > 0
      && storageKey.length <= 512
      && segments.length <= 8
      && segments.every((segment) => (
        segment !== "."
        && segment !== ".."
        && /^[A-Za-z0-9_-][A-Za-z0-9._-]*$/.test(segment)
      ));

    if (!isSafe || storageKey.includes("\\")) {
      throw new TypeError("Invalid audio storage key.");
    }

    const filePath = resolve(this.rootDirectory, ...segments);
    if (!isWithinDirectory(this.rootDirectory, filePath) || filePath === this.rootDirectory) {
      throw new TypeError("Invalid audio storage key.");
    }
    return filePath;
  }

  private async ensureSafeParent(filePath: string): Promise<void> {
    await mkdir(this.rootDirectory, { recursive: true });
    const rootRealPath = await realpath(this.rootDirectory);
    await mkdir(dirname(filePath), { recursive: true });
    const parentRealPath = await realpath(dirname(filePath));

    if (!isWithinDirectory(rootRealPath, parentRealPath)) {
      throw new TypeError("Audio storage key resolves outside the private storage directory.");
    }
  }
}
