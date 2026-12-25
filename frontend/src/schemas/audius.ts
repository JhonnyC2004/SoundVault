import { z } from "zod";

export const AudiusTrackItemSchema = z.object({
  id: z.string().regex(/^[A-Za-z0-9]{4,16}$/),
  title: z.string().min(1).max(500),
  artist: z.string().min(1).max(200),
  durationSeconds: z.number().int().min(0),
  artworkUrl: z.string().url().nullable(),
  isDownloadable: z.boolean(),
  genre: z.string().nullable(),
  permalink: z.string().url().nullable(),
}).strict();

export const AudiusListResponseSchema = z.object({
  items: z.array(AudiusTrackItemSchema),
}).strict();

export type AudiusTrackItem = z.infer<typeof AudiusTrackItemSchema>;
