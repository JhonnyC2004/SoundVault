import { z } from "zod";

export const TrackParamsSchema = z.object({
  trackId: z.string().uuid(),
}).strict();

export const ArtistParamsSchema = z.object({
  artistId: z.string().uuid(),
}).strict();

export const AlbumParamsSchema = z.object({
  albumId: z.string().uuid(),
}).strict();

export const CatalogQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(20),
  cursor: z.string().min(1).max(512).optional(),
}).strict();

export const SearchQuerySchema = z.object({
  q: z.string().trim().min(2).max(100),
  type: z.enum(["all", "tracks", "artists", "albums", "playlists"]).default("all"),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  cursor: z.string().min(1).max(512).optional(),
}).strict();

export const SearchCursorSchema = z.object({
  id: z.string().uuid(),
  createdAt: z.string().datetime(),
  type: z.enum(["track", "artist", "album", "playlist"]),
  q: z.string().min(2).max(100),
  filter: z.enum(["all", "tracks", "artists", "albums", "playlists"]),
}).strict();

export const HistoryBodySchema = z.object({
  id: z.string().uuid(),
  trackId: z.string().uuid(),
  progressMs: z.number().int().nonnegative(),
}).strict();

export const HistoryQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(50),
  cursor: z.string().min(1).max(512).optional(),
}).strict();

export const UploadMetadataSchema = z.object({
  title: z.string().trim().min(1).max(200).optional(),
  artistName: z.string().trim().min(1).max(150).optional(),
  albumTitle: z.string().trim().min(1).max(200).optional(),
  licenseName: z.string().trim().min(1).max(100).optional(),
  rightsConfirmed: z.literal("true"),
}).strict();

export type CatalogQuery = z.infer<typeof CatalogQuerySchema>;
export type TrackParams = z.infer<typeof TrackParamsSchema>;
export type ArtistParams = z.infer<typeof ArtistParamsSchema>;
export type AlbumParams = z.infer<typeof AlbumParamsSchema>;
export type SearchQuery = z.infer<typeof SearchQuerySchema>;
export type SearchCursor = z.infer<typeof SearchCursorSchema>;
export type HistoryBody = z.infer<typeof HistoryBodySchema>;
export type HistoryQuery = z.infer<typeof HistoryQuerySchema>;
export type UploadMetadata = z.infer<typeof UploadMetadataSchema>;
