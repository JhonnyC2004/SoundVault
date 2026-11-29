import { Prisma } from "@prisma/client";

import { prisma } from "../db/prisma.js";
import type { TrackCursor } from "../validators/tracks-schemas.js";

export const publicTrackSelect = {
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

const streamTrackSelect = {
  id: true,
  title: true,
  durationMs: true,
  mimeType: true,
  sizeBytes: true,
  checksum: true,
  version: true,
  licenseName: true,
  sourceAttribution: true,
  storageKey: true,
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

export type StreamTrackRecord = Prisma.TrackGetPayload<{
  select: typeof streamTrackSelect;
}>;

export class TrackRepository {
  async listVisible(
    limit: number,
    cursor: TrackCursor | undefined,
    userId: string | undefined,
    filters: { artistId?: string; albumId?: string } = {},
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
    const filterConditions: Prisma.TrackWhereInput[] = [];
    if (filters.artistId) {
      filterConditions.push({ artistId: filters.artistId });
    }
    if (filters.albumId) {
      filterConditions.push({ albumId: filters.albumId });
    }

    return prisma.track.findMany({
      where: {
        AND: [
          visibilityFilter,
          ...filterConditions,
          ...(cursorFilter ? [cursorFilter] : []),
        ],
      },
      orderBy: [
        { createdAt: "desc" },
        { id: "desc" },
      ],
      take: limit,
      select: publicTrackSelect,
    });
  }

  async findVisibleById(
    id: string,
    userId: string | undefined,
  ): Promise<StreamTrackRecord | null> {
    const visibility: Prisma.TrackWhereInput = userId
      ? {
          OR: [
            { visibility: "PUBLIC" },
            { uploadedById: userId },
          ],
        }
      : { visibility: "PUBLIC" };

    return prisma.track.findFirst({
      where: {
        AND: [
          { id },
          visibility,
        ],
      },
      select: streamTrackSelect,
    });
  }

  async findVisibleIds(
    ids: string[],
    userId: string | undefined,
  ): Promise<string[]> {
    const visibility: Prisma.TrackWhereInput = userId
      ? {
          OR: [
            { visibility: "PUBLIC" },
            { uploadedById: userId },
          ],
        }
      : { visibility: "PUBLIC" };
    const tracks = await prisma.track.findMany({
      where: { AND: [{ id: { in: ids } }, visibility] },
      select: { id: true },
    });
    return tracks.map(({ id }) => id);
  }

  async createUploadedTrack(input: {
    title: string;
    artistName: string;
    normalizedArtistName: string;
    albumTitle?: string;
    uploadedById: string;
    mimeType: string;
    sizeBytes: bigint;
    durationMs: number;
    licenseName: string;
    storageKey: string;
    checksum: string;
  }): Promise<PublicTrackRecord> {
    return prisma.$transaction(async (transaction) => {
      const artist = await transaction.artist.upsert({
        where: { normalizedName: input.normalizedArtistName },
        create: {
          name: input.artistName,
          normalizedName: input.normalizedArtistName,
        },
        update: { name: input.artistName },
        select: { id: true },
      });

      const album = input.albumTitle
        ? await transaction.album.upsert({
            where: {
              artistId_title: {
                artistId: artist.id,
                title: input.albumTitle,
              },
            },
            create: {
              artistId: artist.id,
              title: input.albumTitle,
            },
            update: {},
            select: { id: true },
          })
        : null;

      return transaction.track.create({
        data: {
          title: input.title,
          artistId: artist.id,
          albumId: album?.id,
          uploadedById: input.uploadedById,
          visibility: "PRIVATE",
          durationMs: input.durationMs,
          mimeType: input.mimeType,
          sizeBytes: input.sizeBytes,
          licenseName: input.licenseName,
          storageKey: input.storageKey,
          checksum: input.checksum,
        },
        select: publicTrackSelect,
      });
    });
  }
}
