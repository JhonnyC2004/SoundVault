import { z } from "zod";

export const FavoriteTrackParamsSchema = z.object({
  trackId: z.string().uuid(),
}).strict();

export type FavoriteTrackParams = z.infer<typeof FavoriteTrackParamsSchema>;
