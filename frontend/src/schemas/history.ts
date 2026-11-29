import { z } from "zod";

import { PublicTrackSchema } from "./track";

export const HistoryPageSchema = z.object({
  items: z.array(z.object({
    id: z.string().uuid(),
    playedAt: z.string().datetime(),
    progressMs: z.number().int().nonnegative(),
    track: PublicTrackSchema,
  }).strict()),
  nextCursor: z.string().nullable(),
}).strict();

export type HistoryItem = z.infer<typeof HistoryPageSchema>["items"][number];
