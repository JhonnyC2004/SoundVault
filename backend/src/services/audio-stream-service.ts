import { HttpError } from "../errors/http-error.js";
import type { StreamTrackRecord } from "../repositories/track-repository.js";
import type { AudioStorage, AudioByteRange } from "../storage/audio-storage.js";
import type { Readable } from "node:stream";

interface StreamPlan {
  statusCode: 200 | 206 | 416;
  mimeType: string;
  totalBytes: number;
  range?: AudioByteRange;
  contentRange?: string;
  body?: Readable;
}

export interface VisibleTrackReader {
  findVisibleById(
    id: string,
    userId: string | undefined,
  ): Promise<StreamTrackRecord | null>;
}

export type AudioStreamStorage = Pick<AudioStorage, "getMetadata" | "read">;

function parseRange(rangeHeader: string | undefined, totalBytes: number): AudioByteRange | null | false {
  if (!rangeHeader) {
    return null;
  }
  const match = /^bytes=(\d*)-(\d*)$/.exec(rangeHeader);
  if (!match || (!match[1] && !match[2])) {
    return false;
  }

  const total = BigInt(totalBytes);
  if (!match[1]) {
    const suffixLength = BigInt(match[2]);
    if (suffixLength <= 0n || total === 0n) {
      return false;
    }
    const start = suffixLength >= total ? 0 : total - suffixLength;
    return { start: Number(start), end: totalBytes - 1 };
  }

  const requestedStart = BigInt(match[1]);
  if (requestedStart >= total) {
    return false;
  }
  const start = Number(requestedStart);
  const requestedEnd = match[2] ? BigInt(match[2]) : total - 1n;
  if (requestedEnd < requestedStart) {
    return false;
  }
  return {
    start,
    end: Number(requestedEnd >= total ? total - 1n : requestedEnd),
  };
}

export class AudioStreamService {
  constructor(
    private readonly repository: VisibleTrackReader,
    private readonly storage: AudioStreamStorage,
  ) {}

  async open(
    trackId: string,
    userId: string | undefined,
    rangeHeader: string | undefined,
  ): Promise<StreamPlan> {
    const track = await this.repository.findVisibleById(trackId, userId);
    if (!track) {
      throw new HttpError(404, "NOT_FOUND", "Pista no encontrada.");
    }

    const storageMetadata = await this.storage.getMetadata(track.storageKey);
    if (!storageMetadata) {
      throw new HttpError(404, "NOT_FOUND", "Pista no encontrada.");
    }
    if (
      storageMetadata.sizeBytes > BigInt(Number.MAX_SAFE_INTEGER)
      || storageMetadata.mimeType !== track.mimeType
      || storageMetadata.sizeBytes !== track.sizeBytes
    ) {
      throw new HttpError(500, "INTERNAL_ERROR", "Error interno del servidor.");
    }

    const totalBytes = Number(storageMetadata.sizeBytes);
    const range = parseRange(rangeHeader, totalBytes);
    if (range === false) {
      return {
        statusCode: 416,
        mimeType: track.mimeType,
        totalBytes,
        contentRange: `bytes */${totalBytes}`,
      };
    }
    if (range) {
      return {
        statusCode: 206,
        mimeType: track.mimeType,
        totalBytes,
        range,
        contentRange: `bytes ${range.start}-${range.end}/${totalBytes}`,
        body: await this.storage.read(track.storageKey, range),
      };
    }
    return {
      statusCode: 200,
      mimeType: track.mimeType,
      totalBytes,
      body: await this.storage.read(track.storageKey),
    };
  }
}
