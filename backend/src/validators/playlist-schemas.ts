import { z } from "zod";

const UuidSchema = z.string().uuid();

export const PlaylistParamsSchema = z.object({
  playlistId: UuidSchema,
}).strict();

export const PlaylistTrackParamsSchema = z.object({
  playlistId: UuidSchema,
  trackId: UuidSchema,
}).strict();

export const PlaylistMemberParamsSchema = z.object({
  playlistId: UuidSchema,
  userId: UuidSchema,
}).strict();

export const PlaylistCreateSchema = z.object({
  name: z.string().trim().min(1).max(100),
  description: z.string().trim().max(500).optional(),
  visibility: z.enum(["PRIVATE", "PUBLIC"]).default("PRIVATE"),
}).strict();

export const PlaylistPatchSchema = z.object({
  name: z.string().trim().min(1).max(100).optional(),
  description: z.string().trim().max(500).nullable().optional(),
  visibility: z.enum(["PRIVATE", "PUBLIC"]).optional(),
}).strict().refine((value) => Object.keys(value).length > 0);

export const PlaylistAddTracksSchema = z.object({
  trackIds: z.array(UuidSchema)
    .min(1)
    .max(100)
    .refine((ids) => new Set(ids).size === ids.length),
}).strict();

export const PlaylistOrderSchema = z.object({
  trackIds: z.array(UuidSchema)
    .max(5000)
    .refine((ids) => new Set(ids).size === ids.length),
}).strict();

export const PlaylistMemberUpdateSchema = z.object({
  role: z.enum(["EDITOR", "VIEWER"]),
}).strict();

export const PlaylistMemberInviteSchema = z.object({
  email: z.string().trim().email().max(254),
  role: z.enum(["EDITOR", "VIEWER"]),
}).strict();

export type PlaylistParams = z.infer<typeof PlaylistParamsSchema>;
export type PlaylistTrackParams = z.infer<typeof PlaylistTrackParamsSchema>;
export type PlaylistMemberParams = z.infer<typeof PlaylistMemberParamsSchema>;
export type PlaylistCreate = z.infer<typeof PlaylistCreateSchema>;
export type PlaylistPatch = z.infer<typeof PlaylistPatchSchema>;
export type PlaylistAddTracks = z.infer<typeof PlaylistAddTracksSchema>;
export type PlaylistOrder = z.infer<typeof PlaylistOrderSchema>;
export type PlaylistMemberUpdate = z.infer<typeof PlaylistMemberUpdateSchema>;
export type PlaylistMemberInvite = z.infer<typeof PlaylistMemberInviteSchema>;
