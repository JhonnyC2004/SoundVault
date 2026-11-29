import { z } from "zod";

import { PublicTrackSchema, type PublicTrack } from "./track";

export const SearchTypeSchema = z.enum([
  "all",
  "tracks",
  "artists",
  "albums",
  "playlists",
]);

export const SearchItemSchema = z.discriminatedUnion("type", [
  z.object({
    ...PublicTrackSchema.shape,
    type: z.literal("track"),
  }).strict(),
  z.object({
    type: z.literal("artist"),
    id: z.string().uuid(),
    name: z.string(),
  }).strict(),
  z.object({
    type: z.literal("album"),
    id: z.string().uuid(),
    title: z.string(),
    artist: z.object({
      id: z.string().uuid(),
      name: z.string(),
    }).strict(),
  }).strict(),
  z.object({
    type: z.literal("playlist"),
    id: z.string().uuid(),
    name: z.string(),
    description: z.string().nullable(),
    visibility: z.enum(["PRIVATE", "PUBLIC"]),
    createdAt: z.string().datetime(),
  }).strict(),
]);

export const SearchPageSchema = z.object({
  items: z.array(SearchItemSchema),
  nextCursor: z.string().nullable(),
}).strict();

export type SearchType = z.infer<typeof SearchTypeSchema>;
export type SearchItem = z.infer<typeof SearchItemSchema>;
export type SearchPage = z.infer<typeof SearchPageSchema>;
export type SearchTrack = Extract<SearchItem, { type: "track" }>;

export function searchTrackToPublicTrack(item: SearchTrack): PublicTrack {
  const { type, ...track } = item;
  void type;
  return PublicTrackSchema.parse(track);
}
