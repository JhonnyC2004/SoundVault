import { HttpError } from "../errors/http-error.js";
import type { FavoriteRepository } from "../repositories/favorite-repository.js";
import type { TrackRepository } from "../repositories/track-repository.js";
import type { CatalogQuery } from "../validators/catalog-schemas.js";
import { decodeTrackCursor, encodeTrackCursor } from "./track-cursor.js";
import { toPublicTrack } from "./track-service.js";

export class FavoriteService {
  constructor(
    private readonly repository: FavoriteRepository,
    private readonly trackRepository: TrackRepository,
  ) {}

  async list(userId: string, query: CatalogQuery) {
    const cursor = decodeTrackCursor(query.cursor);
    const records = await this.repository.list(
      userId,
      query.limit + 1,
      cursor,
    );
    const pageRecords = records.slice(0, query.limit);
    const lastRecord = pageRecords.at(-1);
    return {
      items: pageRecords.map(({ track }) => toPublicTrack(track)),
      nextCursor: records.length > query.limit && lastRecord
        ? encodeTrackCursor({
            id: lastRecord.track.id,
            createdAt: lastRecord.createdAt.toISOString(),
          })
        : null,
    };
  }

  async add(userId: string, trackId: string): Promise<void> {
    if (!await this.trackRepository.findVisibleById(trackId, userId)) {
      throw new HttpError(404, "NOT_FOUND", "Pista no encontrada.");
    }
    await this.repository.add(userId, trackId);
  }

  async remove(userId: string, trackId: string): Promise<void> {
    await this.repository.remove(userId, trackId);
  }
}
