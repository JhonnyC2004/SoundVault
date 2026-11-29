import { z } from "zod";

export const TracksQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(20),
  cursor: z.string().min(1).max(512).optional(),
  artistId: z.string().uuid().optional(),
  albumId: z.string().uuid().optional(),
}).strict();

export const TrackCursorSchema = z.object({
  id: z.string().uuid(),
  createdAt: z.string().datetime(),
}).strict();

export type TracksQuery = z.infer<typeof TracksQuerySchema>;
export type TrackCursor = z.infer<typeof TrackCursorSchema>;
