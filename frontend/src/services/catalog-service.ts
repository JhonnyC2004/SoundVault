import { z } from "zod";

import { PublicTrackSchema, type PublicTrack } from "../schemas/track";
import { ApiClient, getApiClient } from "./api-client";

const TrackPageSchema = z.object({
  items: z.array(PublicTrackSchema),
  nextCursor: z.string().nullable(),
}).strict();

export const ArtistSummarySchema = z.object({
  id: z.string().uuid(),
  name: z.string(),
}).strict();

export const AlbumSummarySchema = z.object({
  id: z.string().uuid(),
  title: z.string(),
  artist: ArtistSummarySchema,
}).strict();

export const ArtistDetailSchema = z.object({
  artist: ArtistSummarySchema,
  albums: z.object({
    items: z.array(AlbumSummarySchema),
    nextCursor: z.string().nullable(),
  }).strict(),
}).strict();

export const DiscoverResponseSchema = z.object({
  dateKey: z.string(),
  dailyMix: z.array(PublicTrackSchema),
  recommended: z.array(PublicTrackSchema),
  becauseYouListen: z.object({
    artist: ArtistSummarySchema,
    tracks: z.array(PublicTrackSchema),
  }).nullable(),
}).strict();

export const RadioResponseSchema = z.object({
  seedTrackId: z.string().uuid(),
  items: z.array(PublicTrackSchema),
}).strict();

export type ArtistDetail = z.infer<typeof ArtistDetailSchema>;
export type AlbumSummary = z.infer<typeof AlbumSummarySchema>;
export type DiscoverResponse = z.infer<typeof DiscoverResponseSchema>;
export type RadioResponse = z.infer<typeof RadioResponseSchema>;

export class CatalogService {
  constructor(private readonly api: ApiClient = getApiClient()) {}

  async listTracks(signal?: AbortSignal): Promise<PublicTrack[]> {
    const page = await this.api.getJson(
      "/tracks?limit=100",
      TrackPageSchema,
      signal,
    );
    return page.items;
  }

  async listArtistTracks(artistId: string, signal?: AbortSignal): Promise<PublicTrack[]> {
    const page = await this.api.getJson(
      `/tracks?artistId=${encodeURIComponent(artistId)}&limit=100`,
      TrackPageSchema,
      signal,
    );
    return page.items;
  }

  getTrack(trackId: string, signal?: AbortSignal): Promise<PublicTrack> {
    return this.api.getJson(
      `/tracks/${encodeURIComponent(trackId)}`,
      PublicTrackSchema,
      signal,
    );
  }

  getArtist(artistId: string, signal?: AbortSignal): Promise<ArtistDetail> {
    return this.api.getJson(
      `/artists/${encodeURIComponent(artistId)}?limit=50`,
      ArtistDetailSchema,
      signal,
    );
  }

  async getAlbumTracks(albumId: string, signal?: AbortSignal): Promise<PublicTrack[]> {
    const page = await this.api.getJson(
      `/albums/${encodeURIComponent(albumId)}/tracks?limit=100`,
      TrackPageSchema,
      signal,
    );
    return page.items;
  }

  getDiscover(signal?: AbortSignal): Promise<DiscoverResponse> {
    return this.api.getJson("/discover", DiscoverResponseSchema, signal);
  }

  getRadio(trackId: string, signal?: AbortSignal): Promise<RadioResponse> {
    return this.api.getJson(
      `/tracks/${encodeURIComponent(trackId)}/radio`,
      RadioResponseSchema,
      signal,
    );
  }

  async verifyConnection(signal?: AbortSignal): Promise<void> {
    await this.api.getJson(
      "/tracks?limit=1",
      TrackPageSchema,
      signal,
    );
  }
}

let singleton: CatalogService | undefined;

export function getCatalogService(): CatalogService {
  singleton ??= new CatalogService();
  return singleton;
}
