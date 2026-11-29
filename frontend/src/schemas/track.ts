import { z } from "zod";

export const PublicTrackSchema = z.object({
  id: z.string().uuid(),
  title: z.string(),
  durationMs: z.number().int().positive(),
  mimeType: z.enum([
    "audio/mpeg",
    "audio/mp4",
    "audio/ogg",
    "audio/wav",
    "audio/flac",
  ]),
  sizeBytes: z.number().int().nonnegative().safe(),
  checksum: z.string().regex(/^[a-f0-9]{64}$/),
  version: z.number().int().positive(),
  licenseName: z.string(),
  sourceAttribution: z.string().nullable(),
  artist: z.object({
    id: z.string().uuid(),
    name: z.string(),
  }).strict(),
  album: z.object({
    id: z.string().uuid(),
    title: z.string(),
  }).strict().nullable(),
  coverUrl: z.string().nullable(),
  createdAt: z.string().datetime(),
}).strict();

export type PublicTrack = z.infer<typeof PublicTrackSchema>;
