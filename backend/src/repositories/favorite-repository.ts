import { Prisma } from "@prisma/client";

import { prisma } from "../db/prisma.js";
import { publicTrackSelect } from "./track-repository.js";
import type { TrackCursor } from "../validators/tracks-schemas.js";

const favoriteSelect = {
  createdAt: true,
  track: { select: publicTrackSelect },
} satisfies Prisma.UserFavoriteSelect;

export type FavoriteRecord = Prisma.UserFavoriteGetPayload<{
  select: typeof favoriteSelect;
}>;

export class FavoriteRepository {
  async list(
    userId: string,
    limit: number,
    cursor: TrackCursor | undefined,
  ): Promise<FavoriteRecord[]> {
    return prisma.userFavorite.findMany({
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
                { createdAt: { lt: new Date(cursor.createdAt) } },
                {
                  createdAt: new Date(cursor.createdAt),
                  trackId: { lt: cursor.id },
                },
              ],
            }
          : {}),
      },
      orderBy: [{ createdAt: "desc" }, { trackId: "desc" }],
      take: limit,
      select: favoriteSelect,
    });
  }

  async add(userId: string, trackId: string): Promise<void> {
    await prisma.userFavorite.upsert({
      where: { userId_trackId: { userId, trackId } },
      create: { userId, trackId },
      update: {},
    });
  }

  async remove(userId: string, trackId: string): Promise<void> {
    await prisma.userFavorite.deleteMany({ where: { userId, trackId } });
  }
}
