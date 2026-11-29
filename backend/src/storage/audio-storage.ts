import type { Readable } from "node:stream";

export interface AudioStorageMetadata {
  sizeBytes: bigint;
  mimeType: string;
}

export interface AudioByteRange {
  start: number;
  end: number;
}

export interface AudioStorage {
  write(storageKey: string, source: Readable, mimeType: string): Promise<void>;
  read(storageKey: string, range?: AudioByteRange): Promise<Readable>;
  getMetadata(storageKey: string): Promise<AudioStorageMetadata | null>;
  delete(storageKey: string): Promise<void>;
}
