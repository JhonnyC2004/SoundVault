import { HttpError } from "../errors/http-error.js";
import type { HistoryRepository } from "../repositories/history-repository.js";
import type { TrackRepository } from "../repositories/track-repository.js";
import type { HistoryBody, HistoryQuery } from "../validators/catalog-schemas.js";
import { decodeHistoryCursor, encodeHistoryCursor } from "./history-cursor.js";
import { toPublicTrack } from "./track-service.js";

export class HistoryService {
  constructor(
    private readonly historyRepository: HistoryRepository,
    private readonly trackRepository: TrackRepository,
  ) {}

  async create(userId: string, input: HistoryBody): Promise<{
    id: string;
    playedAt: Date;
    created: boolean;
  }> {
    const track = await this.trackRepository.findVisibleById(input.trackId, userId);
    if (!track) {
      throw new HttpError(404, "NOT_FOUND", "Pista no encontrada.");
    }
    if (input.progressMs > track.durationMs) {
      throw new HttpError(400, "VALIDATION_ERROR", "Solicitud no válida.");
    }

    const result = await this.historyRepository.create(userId, input);
    return {
      id: result.record.id,
      playedAt: result.record.playedAt,
      created: result.created,
    };
  }

  async list(userId: string, query: HistoryQuery) {
    const cursor = decodeHistoryCursor(query.cursor);
    const records = await this.historyRepository.list(
      userId,
      query.limit + 1,
      cursor,
    );
    const pageRecords = records.slice(0, query.limit);
    const lastRecord = pageRecords.at(-1);
    return {
      items: pageRecords.map((record) => ({
        id: record.id,
        playedAt: record.playedAt,
        progressMs: record.progressMs,
        track: toPublicTrack(record.track),
      })),
      nextCursor: records.length > query.limit && lastRecord
        ? encodeHistoryCursor({
            id: lastRecord.id,
            playedAt: lastRecord.playedAt.toISOString(),
          })
        : null,
    };
  }
}
