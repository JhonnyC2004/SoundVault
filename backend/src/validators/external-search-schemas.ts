import { z } from "zod";

export const ExternalSearchSourceSchema = z.enum([
  "all",
  "youtube",
  "spotify",
]);

export const ExternalSearchProviderSchema = z.enum([
  "youtube",
  "spotify",
]);

export const ExternalSearchQuerySchema = z.object({
  q: z.string().trim().min(2).max(100),
  source: ExternalSearchSourceSchema.default("all"),
  limit: z.coerce.number().int().min(1).max(20).default(10),
}).strict();

export const ExternalSearchStatusSchema = z.enum([
  "ready",
  "not_configured",
  "unavailable",
]);

export const ExternalSearchItemSchema = z.object({
  source: ExternalSearchProviderSchema,
  id: z.string().min(1).max(128),
  title: z.string().min(1).max(500),
  creator: z.string().min(1).max(300),
  url: z.string().url(),
}).strict();

export const ExternalSearchResponseSchema = z.object({
  items: z.array(ExternalSearchItemSchema),
  providers: z.array(z.object({
    source: ExternalSearchProviderSchema,
    status: ExternalSearchStatusSchema,
  }).strict()),
}).strict();

export type ExternalSearchQuery = z.infer<typeof ExternalSearchQuerySchema>;
export type ExternalSearchItem = z.infer<typeof ExternalSearchItemSchema>;
export type ExternalSearchResponse = z.infer<typeof ExternalSearchResponseSchema>;
