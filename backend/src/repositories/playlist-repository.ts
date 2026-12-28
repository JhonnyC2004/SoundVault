import { Prisma } from "@prisma/client";

import { prisma } from "../db/prisma.js";
import { HttpError } from "../errors/http-error.js";
import { publicTrackSelect } from "./track-repository.js";
import type { PlaylistCursor } from "../services/playlist-cursor.js";
import type {
  PlaylistCreate,
  PlaylistPatch,
} from "../validators/playlist-schemas.js";

const playlistSelect = {
  id: true,
  ownerId: true,
  name: true,
  description: true,
  visibility: true,
  createdAt: true,
  updatedAt: true,
  _count: { select: { tracks: true } },
} satisfies Prisma.PlaylistSelect;

const playlistTrackSelect = {
  position: true,
  track: { select: publicTrackSelect },
} satisfies Prisma.PlaylistTrackSelect;

export type PlaylistRecord = Prisma.PlaylistGetPayload<{
  select: typeof playlistSelect;
}>;

export type PlaylistTrackRecord = Prisma.PlaylistTrackGetPayload<{
  select: typeof playlistTrackSelect;
}>;

export type PlaylistMemberRecord = Prisma.PlaylistMemberGetPayload<{
  select: {
    userId: true;
    role: true;
    createdAt: true;
    user: { select: { displayName: true } };
  };
}>;

function visiblePlaylistWhere(userId: string | undefined): Prisma.PlaylistWhereInput {
  return {
    OR: [
      { visibility: "PUBLIC" },
      ...(userId
        ? [
            { ownerId: userId },
            { members: { some: { userId } } },
          ]
        : []),
    ],
  };
}

function visibleTrackWhere(userId: string | undefined): Prisma.TrackWhereInput {
  return userId
    ? {
        OR: [
          { visibility: "PUBLIC" },
          { uploadedById: userId },
        ],
      }
    : { visibility: "PUBLIC" };
}

function cursorWhere(cursor: PlaylistCursor | undefined): Prisma.PlaylistTrackWhereInput {
  return cursor ? { position: { gt: cursor.position } } : {};
}

function isUniqueConstraint(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError
    && error.code === "P2002";
}

export class PlaylistRepository {
  async listAccessible(
    limit: number,
    cursor: { id: string; createdAt: Date } | undefined,
    userId: string | undefined,
  ): Promise<PlaylistRecord[]> {
    return prisma.playlist.findMany({
      where: {
        AND: [
          visiblePlaylistWhere(userId),
          ...(cursor
            ? [{
                OR: [
                  { createdAt: { lt: cursor.createdAt } },
                  { createdAt: cursor.createdAt, id: { lt: cursor.id } },
                ],
              }]
            : []),
        ],
      },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: limit,
      select: playlistSelect,
    });
  }

  findVisibleById(
    playlistId: string,
    userId: string | undefined,
  ): Promise<PlaylistRecord | null> {
    return prisma.playlist.findFirst({
      where: { AND: [{ id: playlistId }, visiblePlaylistWhere(userId)] },
      select: playlistSelect,
    });
  }

  findById(playlistId: string): Promise<PlaylistRecord | null> {
    return prisma.playlist.findUnique({
      where: { id: playlistId },
      select: playlistSelect,
    });
  }

  findMemberRole(playlistId: string, userId: string): Promise<"EDITOR" | "VIEWER" | null> {
    return prisma.playlistMember.findUnique({
      where: { playlistId_userId: { playlistId, userId } },
      select: { role: true },
    }).then((member) => member?.role ?? null);
  }

  async findMemberRoles(
    playlistIds: string[],
    userId: string,
  ): Promise<Map<string, "EDITOR" | "VIEWER">> {
    const members = await prisma.playlistMember.findMany({
      where: { playlistId: { in: playlistIds }, userId },
      select: { playlistId: true, role: true },
    });
    return new Map(members.map(({ playlistId, role }) => [playlistId, role]));
  }

  async visibleTrackCounts(
    playlistIds: string[],
    userId: string | undefined,
  ): Promise<Map<string, number>> {
    if (playlistIds.length === 0) {
      return new Map();
    }
    const counts = await prisma.playlistTrack.groupBy({
      by: ["playlistId"],
      where: {
        playlistId: { in: playlistIds },
        track: visibleTrackWhere(userId),
      },
      _count: { _all: true },
    });
    return new Map(counts.map(({ playlistId, _count }) => [
      playlistId,
      _count._all,
    ]));
  }

  create(ownerId: string, input: PlaylistCreate): Promise<PlaylistRecord> {
    return prisma.playlist.create({
      data: { ...input, ownerId },
      select: playlistSelect,
    });
  }

  update(playlistId: string, input: PlaylistPatch): Promise<PlaylistRecord> {
    return prisma.playlist.update({
      where: { id: playlistId },
      data: input,
      select: playlistSelect,
    });
  }

  async delete(playlistId: string): Promise<void> {
    await prisma.playlist.delete({ where: { id: playlistId } });
  }

  listTracks(
    playlistId: string,
    limit: number,
    cursor: PlaylistCursor | undefined,
    userId: string | undefined,
  ): Promise<PlaylistTrackRecord[]> {
    return prisma.playlistTrack.findMany({
      where: {
        playlistId,
        ...cursorWhere(cursor),
        track: visibleTrackWhere(userId),
      },
      orderBy: [{ position: "asc" }, { trackId: "asc" }],
      take: limit,
      select: playlistTrackSelect,
    });
  }

  async appendTracks(
    playlistId: string,
    trackIds: string[],
    addedById: string,
  ): Promise<void> {
    try {
      await prisma.$transaction(async (transaction) => {
        await transaction.$queryRaw(Prisma.sql`
          SELECT "id" FROM "Playlist"
          WHERE "id" = ${playlistId}::uuid
          FOR UPDATE
        `);
        const existing = await transaction.playlistTrack.findMany({
          where: { playlistId, trackId: { in: trackIds } },
          select: { trackId: true },
        });
        if (existing.length > 0) {
          throw new HttpError(409, "CONFLICT", "Una o más pistas ya están en la playlist.");
        }

        const count = await transaction.playlistTrack.count({ where: { playlistId } });
        await transaction.playlistTrack.createMany({
          data: trackIds.map((trackId, index) => ({
            playlistId,
            trackId,
            position: count + index,
            addedById,
          })),
        });
      });
    } catch (error: unknown) {
      if (isUniqueConstraint(error)) {
        throw new HttpError(409, "CONFLICT", "Una o más pistas ya están en la playlist.");
      }
      throw error;
    }
  }

  async removeTrack(playlistId: string, trackId: string): Promise<boolean> {
    return prisma.$transaction(async (transaction) => {
      await transaction.$queryRaw(Prisma.sql`
        SELECT "id" FROM "Playlist"
        WHERE "id" = ${playlistId}::uuid
        FOR UPDATE
      `);
      const entry = await transaction.playlistTrack.findUnique({
        where: { playlistId_trackId: { playlistId, trackId } },
        select: { position: true },
      });
      if (!entry) {
        return false;
      }
      await transaction.playlistTrack.delete({
        where: { playlistId_trackId: { playlistId, trackId } },
      });
      await transaction.playlistTrack.updateMany({
        where: { playlistId, position: { gt: entry.position } },
        data: { position: { decrement: 1 } },
      });
      return true;
    });
  }

  async reorderTracks(playlistId: string, trackIds: string[]): Promise<void> {
    await prisma.$transaction(async (transaction) => {
      await transaction.$queryRaw(Prisma.sql`
        SELECT "id" FROM "Playlist"
        WHERE "id" = ${playlistId}::uuid
        FOR UPDATE
      `);
      const existing = await transaction.playlistTrack.findMany({
        where: { playlistId },
        select: { trackId: true },
      });
      const requestedIds = new Set(trackIds);
      if (
        existing.length !== trackIds.length
        || existing.some(({ trackId }) => !requestedIds.has(trackId))
      ) {
        throw new HttpError(
          400,
          "VALIDATION_ERROR",
          "El orden debe incluir exactamente las pistas actuales.",
        );
      }
      if (trackIds.length === 0) {
        return;
      }

      const values = trackIds.map((trackId, position) => (
        Prisma.sql`(${trackId}::uuid, ${position})`
      ));
      await transaction.$executeRaw(Prisma.sql`
        UPDATE "PlaylistTrack" AS playlist_track
        SET "position" = requested.position
        FROM (VALUES ${Prisma.join(values)}) AS requested("trackId", "position")
        WHERE playlist_track."playlistId" = ${playlistId}::uuid
          AND playlist_track."trackId" = requested."trackId"
      `);
    });
  }

  listMembers(playlistId: string): Promise<PlaylistMemberRecord[]> {
    return prisma.playlistMember.findMany({
      where: { playlistId },
      orderBy: [{ createdAt: "asc" }, { userId: "asc" }],
      select: {
        userId: true,
        role: true,
        createdAt: true,
        user: { select: { displayName: true } },
      },
    });
  }

  async userExists(userId: string): Promise<boolean> {
    return Boolean(await prisma.user.findUnique({
      where: { id: userId },
      select: { id: true },
    }));
  }

  async findUserIdByEmail(email: string): Promise<string | null> {
    const user = await prisma.user.findFirst({
      where: {
        email: {
          equals: email.trim(),
          mode: "insensitive",
        },
      },
      select: { id: true },
    });
    return user?.id ?? null;
  }

  async setMemberRole(
    playlistId: string,
    userId: string,
    role: "EDITOR" | "VIEWER",
  ): Promise<void> {
    await prisma.playlistMember.upsert({
      where: { playlistId_userId: { playlistId, userId } },
      create: { playlistId, userId, role },
      update: { role },
    });
  }

  async removeMember(playlistId: string, userId: string): Promise<void> {
    await prisma.playlistMember.deleteMany({ where: { playlistId, userId } });
  }
}
