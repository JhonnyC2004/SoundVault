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

export const ExternalSearchStatusSchema = z.enum([
  "ready",
  "not_configured",
  "unavailable",
]);

function isYouTubeLink(url: string, id: string): boolean {
  try {
    const parsed = new URL(url);
    return parsed.protocol === "https:"
      && parsed.hostname === "www.youtube.com"
      && parsed.pathname === "/watch"
      && parsed.searchParams.get("v") === id;
  } catch {
    return false;
  }
}

function isSpotifyLink(url: string, id: string): boolean {
  try {
    const parsed = new URL(url);
    return parsed.protocol === "https:"
      && parsed.hostname === "open.spotify.com"
      && parsed.pathname === `/track/${id}`;
  } catch {
    return false;
  }
}

const ExternalSearchItemSchema = z.discriminatedUnion("source", [
  z.object({
    source: z.literal("youtube"),
    id: z.string().regex(/^[A-Za-z0-9_-]{11}$/),
    title: z.string().min(1).max(500),
    creator: z.string().min(1).max(300),
    url: z.string().url(),
  }).strict().refine(({ id, url }) => isYouTubeLink(url, id)),
  z.object({
    source: z.literal("spotify"),
    id: z.string().regex(/^[A-Za-z0-9]{22}$/),
    title: z.string().min(1).max(500),
    creator: z.string().min(1).max(300),
    url: z.string().url(),
  }).strict().refine(({ id, url }) => isSpotifyLink(url, id)),
]);

export const ExternalSearchPageSchema = z.object({
  items: z.array(ExternalSearchItemSchema),
  providers: z.array(z.object({
    source: ExternalSearchProviderSchema,
    status: ExternalSearchStatusSchema,
  }).strict()),
}).strict();

export type ExternalSearchSource = z.infer<typeof ExternalSearchSourceSchema>;
export type ExternalSearchProvider = z.infer<typeof ExternalSearchProviderSchema>;
export type ExternalSearchStatus = z.infer<typeof ExternalSearchStatusSchema>;
export type ExternalSearchItem = z.infer<typeof ExternalSearchItemSchema>;
export type ExternalSearchPage = z.infer<typeof ExternalSearchPageSchema>;
