import { z } from "zod";

import { PublicTrackSchema } from "./track";

export const PlaylistRoleSchema = z.enum(["OWNER", "EDITOR", "VIEWER", "PUBLIC"]);
export const PlaylistVisibilitySchema = z.enum(["PRIVATE", "PUBLIC"]);

export const PlaylistSummarySchema = z.object({
  id: z.string().uuid(),
  ownerId: z.string().uuid(),
  name: z.string(),
  description: z.string().nullable(),
  visibility: PlaylistVisibilitySchema,
  trackCount: z.number().int().nonnegative(),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
  role: PlaylistRoleSchema,
}).strict();

export const PlaylistPageSchema = z.object({
  items: z.array(PlaylistSummarySchema),
  nextCursor: z.string().nullable(),
}).strict();

export const PlaylistTracksPageSchema = z.object({
  items: z.array(z.object({
    position: z.number().int().nonnegative(),
    track: PublicTrackSchema,
  }).strict()),
  nextCursor: z.string().nullable(),
}).strict();

export const PlaylistMembersSchema = z.object({
  items: z.array(z.object({
    userId: z.string().uuid(),
    displayName: z.string(),
    role: z.enum(["EDITOR", "VIEWER"]),
    createdAt: z.string().datetime(),
  }).strict()),
}).strict();

export type PlaylistRole = z.infer<typeof PlaylistRoleSchema>;
export type PlaylistSummary = z.infer<typeof PlaylistSummarySchema>;
export type PlaylistTrack = z.infer<typeof PlaylistTracksPageSchema>["items"][number];
export type PlaylistMember = z.infer<typeof PlaylistMembersSchema>["items"][number];
