import { prisma } from "../db/prisma.js";
import { publicTrackSelect, type PublicTrackRecord } from "./track-repository.js";

function visibleTrackWhere(userId: string | undefined) {
  return userId
    ? {
        OR: [
          { visibility: "PUBLIC" as const },
          { uploadedById: userId },
        ],
      }
    : { visibility: "PUBLIC" as const };
}

export interface RecommendationsRepositoryPort {
  listVisibleTracks(userId: string | undefined, limit: number): Promise<PublicTrackRecord[]>;
  listUserHistoryArtistIds(userId: string, limit: number): Promise<Array<{ artistId: string; artistName: string; trackId: string }>>;
  listUserFavoriteTrackIds(userId: string, limit: number): Promise<string[]>;
  findTrackSeed(trackId: string, userId: string | undefined): Promise<PublicTrackRecord | null>;
}

export class RecommendationsRepository implements RecommendationsRepositoryPort {
  listVisibleTracks(userId: string | undefined, limit: number): Promise<PublicTrackRecord[]> {
    return prisma.track.findMany({
      where: visibleTrackWhere(userId),
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: limit,
      select: publicTrackSelect,
    });
  }

  async listUserHistoryArtistIds(
    userId: string,
    limit: number,
  ): Promise<Array<{ artistId: string; artistName: string; trackId: string }>> {
    const entries = await prisma.playHistory.findMany({
      where: {
        userId,
        track: visibleTrackWhere(userId),
      },
      orderBy: [{ playedAt: "desc" }],
      take: limit,
      select: {
        trackId: true,
        track: {
          select: {
            artist: {
              select: { id: true, name: true },
            },
          },
        },
      },
    });
    return entries.map((entry) => ({
      trackId: entry.trackId,
      artistId: entry.track.artist.id,
      artistName: entry.track.artist.name,
    }));
  }

  async listUserFavoriteTrackIds(userId: string, limit: number): Promise<string[]> {
    const rows = await prisma.userFavorite.findMany({
      where: {
        userId,
        track: visibleTrackWhere(userId),
      },
      orderBy: [{ createdAt: "desc" }],
      take: limit,
      select: { trackId: true },
    });
    return rows.map((row) => row.trackId);
  }

  findTrackSeed(trackId: string, userId: string | undefined): Promise<PublicTrackRecord | null> {
    return prisma.track.findFirst({
      where: {
        id: trackId,
        ...visibleTrackWhere(userId),
      },
      select: publicTrackSelect,
    });
  }
}
