import { HttpError } from "../errors/http-error.js";
import type {
  AlbumRecord,
  ArtistRecord,
  CatalogRepository,
  SearchCatalogRecord,
} from "../repositories/catalog-repository.js";
import type { TrackService, PublicTrack } from "./track-service.js";
import { decodeTrackCursor, encodeTrackCursor } from "./track-cursor.js";
import { decodeSearchCursor, encodeSearchCursor } from "./search-cursor.js";
import { toPublicTrack } from "./track-service.js";
import type { CatalogQuery, SearchQuery } from "../validators/catalog-schemas.js";

interface Page<T> {
  items: T[];
  nextCursor: string | null;
}

type SearchItem =
  | ({ type: "track" } & PublicTrack)
  | { type: "artist"; id: string; name: string }
  | {
      type: "album";
      id: string;
      title: string;
      artist: { id: string; name: string };
    }
  | {
      type: "playlist";
      id: string;
      name: string;
      description: string | null;
      visibility: "PRIVATE" | "PUBLIC";
      createdAt: Date;
    };

function pageCursor(record: { id: string; createdAt: Date }): string {
  return encodeTrackCursor({
    id: record.id,
    createdAt: record.createdAt.toISOString(),
  });
}

function toAlbum(album: AlbumRecord) {
  return {
    id: album.id,
    title: album.title,
    artist: album.artist,
  };
}

function toArtist(artist: ArtistRecord) {
  return {
    id: artist.id,
    name: artist.name,
  };
}

function toSearchItem(record: SearchCatalogRecord): SearchItem {
  switch (record.type) {
    case "track":
      return { type: "track", ...toPublicTrack(record.record) };
    case "artist":
      return { type: "artist", ...toArtist(record.record) };
    case "album":
      return { type: "album", ...toAlbum(record.record) };
    case "playlist":
      return {
        type: "playlist",
        id: record.record.id,
        name: record.record.name,
        description: record.record.description,
        visibility: record.record.visibility,
        createdAt: record.record.createdAt,
      };
  }
}

export class CatalogService {
  constructor(
    private readonly repository: CatalogRepository,
    private readonly trackService: TrackService,
  ) {}

  async listArtists(
    query: CatalogQuery,
    userId: string | undefined,
  ): Promise<Page<ReturnType<typeof toArtist>>> {
    const cursor = decodeTrackCursor(query.cursor);
    const records = await this.repository.listArtists(query.limit + 1, cursor, userId);
    const pageRecords = records.slice(0, query.limit);
    const lastRecord = pageRecords.at(-1);
    return {
      items: pageRecords.map(toArtist),
      nextCursor: records.length > query.limit && lastRecord ? pageCursor(lastRecord) : null,
    };
  }

  async getArtist(
    artistId: string,
    query: CatalogQuery,
    userId: string | undefined,
  ): Promise<{ artist: ReturnType<typeof toArtist>; albums: Page<ReturnType<typeof toAlbum>> }> {
    const artist = await this.repository.findArtist(artistId, userId);
    if (!artist) {
      throw new HttpError(404, "NOT_FOUND", "Artista no encontrado.");
    }

    const cursor = decodeTrackCursor(query.cursor);
    const records = await this.repository.listArtistAlbums(
      artistId,
      query.limit + 1,
      cursor,
      userId,
    );
    const pageRecords = records.slice(0, query.limit);
    const lastRecord = pageRecords.at(-1);
    return {
      artist: toArtist(artist),
      albums: {
        items: pageRecords.map(toAlbum),
        nextCursor: records.length > query.limit && lastRecord ? pageCursor(lastRecord) : null,
      },
    };
  }

  async listAlbums(
    query: CatalogQuery,
    userId: string | undefined,
  ): Promise<Page<ReturnType<typeof toAlbum>>> {
    const cursor = decodeTrackCursor(query.cursor);
    const records = await this.repository.listAlbums(query.limit + 1, cursor, userId);
    const pageRecords = records.slice(0, query.limit);
    const lastRecord = pageRecords.at(-1);
    return {
      items: pageRecords.map(toAlbum),
      nextCursor: records.length > query.limit && lastRecord ? pageCursor(lastRecord) : null,
    };
  }

  async getAlbumTracks(
    albumId: string,
    query: CatalogQuery,
    userId: string | undefined,
  ): Promise<Page<PublicTrack>> {
    const album = await this.repository.findAlbum(albumId, userId);
    if (!album) {
      throw new HttpError(404, "NOT_FOUND", "Álbum no encontrado.");
    }
    return this.trackService.list(query.limit, query.cursor, userId, { albumId });
  }

  async search(
    query: SearchQuery,
    userId: string | undefined,
  ): Promise<Page<SearchItem>> {
    const cursor = decodeSearchCursor(query.cursor, query.q, query.type);
    const records = await this.repository.search({
      query: query.q,
      type: query.type,
      limit: query.limit,
      cursor,
      userId,
    });
    const pageRecords = records.slice(0, query.limit);
    const lastRecord = pageRecords.at(-1);
    return {
      items: pageRecords.map(toSearchItem),
      nextCursor: records.length > query.limit && lastRecord
        ? encodeSearchCursor({
            id: lastRecord.id,
            createdAt: lastRecord.createdAt.toISOString(),
            type: lastRecord.type,
            q: query.q,
            filter: query.type,
          })
        : null,
    };
  }
}
