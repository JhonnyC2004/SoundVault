import { z } from "zod";

export const FeedbackBodySchema = z.object({
  category: z.enum(["suggestion", "bug", "general"]),
  message: z.string().trim().min(5).max(2000),
  email: z.string().trim().email().max(180).optional(),
  appVersion: z.string().trim().max(32).optional(),
}).strict();

export type FeedbackBody = z.infer<typeof FeedbackBodySchema>;
