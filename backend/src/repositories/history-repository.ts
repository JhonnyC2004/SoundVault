import { Prisma } from "@prisma/client";

import { prisma } from "../db/prisma.js";
import { HttpError } from "../errors/http-error.js";
import { publicTrackSelect } from "./track-repository.js";
import type { HistoryBody } from "../validators/catalog-schemas.js";

const historySelect = {
  id: true,
  playedAt: true,
  progressMs: true,
  track: {
    select: publicTrackSelect,
  },
} satisfies Prisma.PlayHistorySelect;

export type HistoryRecord = Prisma.PlayHistoryGetPayload<{
  select: typeof historySelect;
}>;

export interface HistoryCursor {
  id: string;
  playedAt: string;
}

export class HistoryRepository {
  async create(
    userId: string,
    input: HistoryBody,
  ): Promise<{ record: Pick<HistoryRecord, "id" | "playedAt">; created: boolean }> {
    try {
      const record = await prisma.playHistory.create({
        data: {
          id: input.id,
          userId,
          trackId: input.trackId,
          progressMs: input.progressMs,
        },
        select: {
          id: true,
          playedAt: true,
        },
      });
      return { record, created: true };
    } catch (error: unknown) {
      if (
        !(error instanceof Prisma.PrismaClientKnownRequestError)
        || error.code !== "P2002"
      ) {
        throw error;
      }

      const existing = await prisma.playHistory.findUnique({
        where: { id: input.id },
        select: {
          id: true,
          userId: true,
          trackId: true,
          playedAt: true,
        },
      });
      if (!existing || existing.userId !== userId || existing.trackId !== input.trackId) {
        throw new HttpError(409, "CONFLICT", "El registro de historial no coincide.");
      }
      return {
        record: { id: existing.id, playedAt: existing.playedAt },
        created: false,
      };
    }
  }

  async list(
    userId: string,
    limit: number,
    cursor: HistoryCursor | undefined,
  ): Promise<HistoryRecord[]> {
    return prisma.playHistory.findMany({
      where: {
        userId,
        track: {
          OR: [
            { visibility: "PUBLIC" },
            { uploadedById: userId },
          ],
        },
        ...(cursor
          ? {
              OR: [
                { playedAt: { lt: new Date(cursor.playedAt) } },
                {
                  playedAt: new Date(cursor.playedAt),
                  id: { lt: cursor.id },
                },
              ],
            }
          : {}),
      },
      orderBy: [{ playedAt: "desc" }, { id: "desc" }],
      take: limit,
      select: historySelect,
    });
  }
}
