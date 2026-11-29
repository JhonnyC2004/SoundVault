import { Prisma } from "@prisma/client";

import { prisma } from "../db/prisma.js";
import { publicTrackSelect } from "./track-repository.js";
import type { SearchCursor } from "../validators/catalog-schemas.js";
import type { TrackCursor } from "../validators/tracks-schemas.js";

const artistSelect = {
  id: true,
  name: true,
  createdAt: true,
} satisfies Prisma.ArtistSelect;

const albumSelect = {
  id: true,
  title: true,
  createdAt: true,
  artist: {
    select: {
      id: true,
      name: true,
    },
  },
} satisfies Prisma.AlbumSelect;

const playlistSelect = {
  id: true,
  name: true,
  description: true,
  visibility: true,
  createdAt: true,
  ownerId: true,
} satisfies Prisma.PlaylistSelect;

const searchTypeOrder = ["album", "artist", "playlist", "track"] as const;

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

interface SearchCursorWhere {
  createdAt?: {
    lt?: Date;
    lte?: Date;
  };
  OR?: Array<
    | { createdAt: { lt: Date } }
    | { createdAt: Date; id: { lt: string } }
  >;
}

function searchCursorWhere(
  cursor: SearchCursor | undefined,
  type: SearchCursor["type"],
): SearchCursorWhere {
  if (!cursor) {
    return {};
  }
  const cursorDate = new Date(cursor.createdAt);
  const currentTypeIndex = searchTypeOrder.indexOf(type);
  const cursorTypeIndex = searchTypeOrder.indexOf(cursor.type);

  if (currentTypeIndex < cursorTypeIndex) {
    return { createdAt: { lt: cursorDate } };
  }
  if (currentTypeIndex > cursorTypeIndex) {
    return { createdAt: { lte: cursorDate } };
  }
  return {
    OR: [
      { createdAt: { lt: cursorDate } },
      {
        createdAt: cursorDate,
        id: { lt: cursor.id },
      },
    ],
  };
}

export type ArtistRecord = Prisma.ArtistGetPayload<{ select: typeof artistSelect }>;
export type AlbumRecord = Prisma.AlbumGetPayload<{ select: typeof albumSelect }>;
export type PlaylistSearchRecord = Prisma.PlaylistGetPayload<{ select: typeof playlistSelect }>;

export type SearchCatalogRecord =
  | { type: "track"; id: string; createdAt: Date; record: Prisma.TrackGetPayload<{ select: typeof publicTrackSelect }> }
  | { type: "artist"; id: string; createdAt: Date; record: ArtistRecord }
  | { type: "album"; id: string; createdAt: Date; record: AlbumRecord }
  | { type: "playlist"; id: string; createdAt: Date; record: PlaylistSearchRecord };

export class CatalogRepository {
  async listArtists(
    limit: number,
    cursor: TrackCursor | undefined,
    userId: string | undefined,
  ): Promise<ArtistRecord[]> {
    return prisma.artist.findMany({
      where: {
        AND: [
          { tracks: { some: visibleTrackWhere(userId) } },
          ...(cursor
            ? [{
                OR: [
                  { createdAt: { lt: new Date(cursor.createdAt) } },
                  {
                    createdAt: new Date(cursor.createdAt),
                    id: { lt: cursor.id },
                  },
                ],
              }]
            : []),
        ],
      },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: limit,
      select: artistSelect,
    });
  }

  async findArtist(id: string, userId: string | undefined): Promise<ArtistRecord | null> {
    return prisma.artist.findFirst({
      where: {
        id,
        tracks: { some: visibleTrackWhere(userId) },
      },
      select: artistSelect,
    });
  }

  async listArtistAlbums(
    artistId: string,
    limit: number,
    cursor: TrackCursor | undefined,
    userId: string | undefined,
  ): Promise<AlbumRecord[]> {
    return prisma.album.findMany({
      where: {
        artistId,
        tracks: { some: visibleTrackWhere(userId) },
        ...(cursor
          ? {
              OR: [
                { createdAt: { lt: new Date(cursor.createdAt) } },
                {
                  createdAt: new Date(cursor.createdAt),
                  id: { lt: cursor.id },
                },
              ],
            }
          : {}),
      },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: limit,
      select: albumSelect,
    });
  }

  async listAlbums(
    limit: number,
    cursor: TrackCursor | undefined,
    userId: string | undefined,
  ): Promise<AlbumRecord[]> {
    return prisma.album.findMany({
      where: {
        AND: [
          { tracks: { some: visibleTrackWhere(userId) } },
          ...(cursor
            ? [{
                OR: [
                  { createdAt: { lt: new Date(cursor.createdAt) } },
                  {
                    createdAt: new Date(cursor.createdAt),
                    id: { lt: cursor.id },
                  },
                ],
              }]
            : []),
        ],
      },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: limit,
      select: albumSelect,
    });
  }

  async findAlbum(id: string, userId: string | undefined): Promise<AlbumRecord | null> {
    return prisma.album.findFirst({
      where: {
        id,
        tracks: { some: visibleTrackWhere(userId) },
      },
      select: albumSelect,
    });
  }

  async search(input: {
    query: string;
    type: "all" | "tracks" | "artists" | "albums" | "playlists";
    limit: number;
    cursor: SearchCursor | undefined;
    userId: string | undefined;
  }): Promise<SearchCatalogRecord[]> {
    const { query, type, limit, cursor, userId } = input;
    const shouldSearch = (candidate: SearchCatalogRecord["type"]): boolean => (
      type === "all" || type === `${candidate}s`
    );

    const [tracks, artists, albums, playlists] = await Promise.all([
      shouldSearch("track")
        ? prisma.track.findMany({
            where: {
              AND: [
                visibleTrackWhere(userId),
                { title: { contains: query, mode: "insensitive" } },
                searchCursorWhere(cursor, "track"),
              ],
            },
            orderBy: [{ createdAt: "desc" }, { id: "desc" }],
            take: limit + 1,
            select: publicTrackSelect,
          })
        : Promise.resolve([]),
      shouldSearch("artist")
        ? prisma.artist.findMany({
            where: {
              AND: [
                { name: { contains: query, mode: "insensitive" } },
                { tracks: { some: visibleTrackWhere(userId) } },
                searchCursorWhere(cursor, "artist"),
              ],
            },
            orderBy: [{ createdAt: "desc" }, { id: "desc" }],
            take: limit + 1,
            select: artistSelect,
          })
        : Promise.resolve([]),
      shouldSearch("album")
        ? prisma.album.findMany({
            where: {
              AND: [
                { title: { contains: query, mode: "insensitive" } },
                { tracks: { some: visibleTrackWhere(userId) } },
                searchCursorWhere(cursor, "album"),
              ],
            },
            orderBy: [{ createdAt: "desc" }, { id: "desc" }],
            take: limit + 1,
            select: albumSelect,
          })
        : Promise.resolve([]),
      shouldSearch("playlist")
        ? prisma.playlist.findMany({
            where: {
              AND: [
                {
                  OR: [
                    { visibility: "PUBLIC" },
                    ...(userId
                      ? [
                          { ownerId: userId },
                          { members: { some: { userId } } },
                        ]
                      : []),
                  ],
                },
                { name: { contains: query, mode: "insensitive" } },
                searchCursorWhere(cursor, "playlist"),
              ],
            },
            orderBy: [{ createdAt: "desc" }, { id: "desc" }],
            take: limit + 1,
            select: playlistSelect,
          })
        : Promise.resolve([]),
    ]);

    const results: SearchCatalogRecord[] = [
      ...tracks.map((record) => ({ type: "track" as const, id: record.id, createdAt: record.createdAt, record })),
      ...artists.map((record) => ({ type: "artist" as const, id: record.id, createdAt: record.createdAt, record })),
      ...albums.map((record) => ({ type: "album" as const, id: record.id, createdAt: record.createdAt, record })),
      ...playlists.map((record) => ({ type: "playlist" as const, id: record.id, createdAt: record.createdAt, record })),
    ];

    return results.sort((left, right) => (
      right.createdAt.getTime() - left.createdAt.getTime()
      || searchTypeOrder.indexOf(left.type) - searchTypeOrder.indexOf(right.type)
      || right.id.localeCompare(left.id)
    )).slice(0, limit + 1);
  }
}
