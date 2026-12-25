import { z } from "zod";

export const AudiusTrackIdSchema = z.string().regex(/^[A-Za-z0-9]{4,16}$/);

export const AudiusParamsSchema = z.object({
  trackId: AudiusTrackIdSchema,
}).strict();

export const AudiusSearchQuerySchema = z.object({
  q: z.string().trim().min(2).max(120),
  limit: z.coerce.number().int().min(1).max(30).default(15),
  onlyDownloadable: z.enum(["true", "false"]).optional().transform((val) => val === "true"),
}).strict();

export const AudiusTrendingQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(30).default(12),
}).strict();

export const AudiusTrackItemSchema = z.object({
  id: AudiusTrackIdSchema,
  title: z.string().min(1).max(500),
  artist: z.string().min(1).max(200),
  durationSeconds: z.number().int().min(0),
  artworkUrl: z.string().url().nullable(),
  isDownloadable: z.boolean(),
  genre: z.string().nullable(),
  permalink: z.string().url().nullable(),
}).strict();

export type AudiusSearchQuery = z.infer<typeof AudiusSearchQuerySchema>;
export type AudiusTrendingQuery = z.infer<typeof AudiusTrendingQuerySchema>;
export type AudiusTrackItem = z.infer<typeof AudiusTrackItemSchema>;
export type AudiusParams = z.infer<typeof AudiusParamsSchema>;
