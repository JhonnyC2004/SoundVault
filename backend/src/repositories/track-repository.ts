import { Prisma } from "@prisma/client";

import { prisma } from "../db/prisma.js";
import type { TrackCursor } from "../validators/tracks-schemas.js";

const publicTrackSelect = {
  id: true,
  title: true,
  durationMs: true,
  mimeType: true,
  sizeBytes: true,
  checksum: true,
  version: true,
  licenseName: true,
  sourceAttribution: true,
  createdAt: true,
  artist: {
    select: {
      id: true,
      name: true,
    },
  },
  album: {
    select: {
      id: true,
      title: true,
    },
  },
} satisfies Prisma.TrackSelect;

export type PublicTrackRecord = Prisma.TrackGetPayload<{
  select: typeof publicTrackSelect;
}>;

export class TrackRepository {
  async listVisible(
    limit: number,
    cursor: TrackCursor | undefined,
    userId: string | undefined,
  ): Promise<PublicTrackRecord[]> {
    const visibilityFilter: Prisma.TrackWhereInput = userId
      ? {
          OR: [
            { visibility: "PUBLIC" },
            { uploadedById: userId },
          ],
        }
      : { visibility: "PUBLIC" };

    const cursorFilter: Prisma.TrackWhereInput | undefined = cursor
      ? {
          OR: [
            { createdAt: { lt: new Date(cursor.createdAt) } },
            {
              createdAt: new Date(cursor.createdAt),
              id: { lt: cursor.id },
            },
          ],
        }
      : undefined;

    return prisma.track.findMany({
      where: {
        AND: cursorFilter ? [visibilityFilter, cursorFilter] : [visibilityFilter],
      },
      orderBy: [
        { createdAt: "desc" },
        { id: "desc" },
      ],
      take: limit,
      select: publicTrackSelect,
    });
  }
}
