import { z } from "zod";

import { PublicTrackSchema } from "./track";

export const DownloadStateSchema = z.enum([
  "pending",
  "downloading",
  "completed",
  "error",
]);

export const OfflineTrackRecordSchema = z.object({
  trackId: z.string().uuid(),
  track: PublicTrackSchema,
  title: z.string(),
  artistName: z.string(),
  albumTitle: z.string().optional(),
  durationMs: z.number().int().positive(),
  mimeType: PublicTrackSchema.shape.mimeType,
  sizeBytes: z.number().int().nonnegative().safe(),
  checksum: z.string().regex(/^[a-f0-9]{64}$/),
  version: z.number().int().positive(),
  downloadState: DownloadStateSchema,
  audioCacheKey: z.string().min(1),
  bytesReceived: z.number().int().nonnegative().safe(),
  errorCode: z.string().optional(),
  updatedAt: z.string().datetime(),
}).strict();

export const OfflinePlaylistRecordSchema = z.object({
  playlistId: z.string().uuid(),
  name: z.string(),
  trackIds: z.array(z.string().uuid()),
  visibility: z.enum(["PRIVATE", "PUBLIC"]),
  serverUpdatedAt: z.string().datetime(),
  cachedAt: z.string().datetime(),
  downloadState: DownloadStateSchema,
  expectedTrackCount: z.number().int().nonnegative(),
  errorCode: z.string().optional(),
}).strict();

export const DownloadQueueRecordSchema = z.object({
  id: z.string().uuid(),
  trackId: z.string().uuid(),
  playlistId: z.string().uuid().optional(),
  state: DownloadStateSchema,
  bytesReceived: z.number().int().nonnegative().safe(),
  expectedBytes: z.number().int().nonnegative().safe().optional(),
  attempt: z.number().int().positive(),
  errorCode: z.string().optional(),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
}).strict();

export const PlayerStateRecordSchema = z.object({
  id: z.literal("current"),
  queueEntries: z.array(z.object({
    entryId: z.string().uuid(),
    trackId: z.string().uuid(),
  }).strict()).max(5000),
  currentEntryId: z.string().uuid().optional(),
  positionMs: z.number().int().nonnegative().safe(),
  volume: z.number().min(0).max(1),
  shuffle: z.boolean(),
  repeatMode: z.enum(["off", "all", "one"]),
  updatedAt: z.string().datetime(),
}).strict();

export type DownloadState = z.infer<typeof DownloadStateSchema>;
export type OfflineTrackRecord = z.infer<typeof OfflineTrackRecordSchema>;
export type OfflinePlaylistRecord = z.infer<typeof OfflinePlaylistRecordSchema>;
export type DownloadQueueRecord = z.infer<typeof DownloadQueueRecordSchema>;
export type PlayerStateRecord = z.infer<typeof PlayerStateRecordSchema>;
