import { HttpError } from "../errors/http-error.js";
import type { PublicTrackRecord, TrackRepository } from "../repositories/track-repository.js";
import { decodeTrackCursor, encodeTrackCursor } from "./track-cursor.js";

export interface PublicTrack {
  id: string;
  title: string;
  durationMs: number;
  mimeType: string;
  sizeBytes: number;
  checksum: string;
  version: number;
  licenseName: string;
  sourceAttribution: string | null;
  artist: {
    id: string;
    name: string;
  };
  album: {
    id: string;
    title: string;
  } | null;
  coverUrl: null;
  createdAt: Date;
}

export interface TrackPage {
  items: PublicTrack[];
  nextCursor: string | null;
}

export function toPublicTrack(track: PublicTrackRecord): PublicTrack {
  if (track.sizeBytes > BigInt(Number.MAX_SAFE_INTEGER)) {
    throw new HttpError(500, "INTERNAL_ERROR", "Error interno del servidor.");
  }

  return {
    id: track.id,
    title: track.title,
    durationMs: track.durationMs,
    mimeType: track.mimeType,
    sizeBytes: Number(track.sizeBytes),
    checksum: track.checksum,
    version: track.version,
    licenseName: track.licenseName,
    sourceAttribution: track.sourceAttribution,
    artist: track.artist,
    album: track.album,
    coverUrl: null,
    createdAt: track.createdAt,
  };
}

export class TrackService {
  constructor(private readonly repository: TrackRepository) {}

  async list(
    limit: number,
    encodedCursor: string | undefined,
    userId: string | undefined,
    filters: { artistId?: string; albumId?: string } = {},
  ): Promise<TrackPage> {
    const cursor = decodeTrackCursor(encodedCursor);
    const records = await this.repository.listVisible(limit + 1, cursor, userId, filters);
    const hasNextPage = records.length > limit;
    const pageRecords = hasNextPage ? records.slice(0, limit) : records;
    const lastTrack = pageRecords.at(-1);

    return {
      items: pageRecords.map(toPublicTrack),
      nextCursor: hasNextPage && lastTrack
        ? encodeTrackCursor({
            id: lastTrack.id,
            createdAt: lastTrack.createdAt.toISOString(),
          })
        : null,
    };
  }

  async getById(id: string, userId: string | undefined): Promise<PublicTrack> {
    const track = await this.repository.findVisibleById(id, userId);
    if (!track) {
        throw new HttpError(404, "NOT_FOUND", "Pista no encontrada.");
    }
    return toPublicTrack(track);
  }
}
