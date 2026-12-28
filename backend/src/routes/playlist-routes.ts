import { Router } from "express";

import { createPlaylistController } from "../controllers/playlist-controller.js";
import {
  createOptionalAuthentication,
  createRequiredAuthentication,
} from "../middleware/authentication.js";
import type { AuthService } from "../services/auth-service.js";
import type { PlaylistService } from "../services/playlist-service.js";
import { CatalogQuerySchema } from "../validators/catalog-schemas.js";
import {
  PlaylistAddTracksSchema,
  PlaylistCreateSchema,
  PlaylistMemberInviteSchema,
  PlaylistMemberParamsSchema,
  PlaylistMemberUpdateSchema,
  PlaylistOrderSchema,
  PlaylistParamsSchema,
  PlaylistPatchSchema,
  PlaylistTrackParamsSchema,
} from "../validators/playlist-schemas.js";
import {
  validateBody,
  validateParams,
  validateParamsAndBody,
  validateParamsAndQuery,
  validateQuery,
} from "../validators/validated-handler.js";

export function createPlaylistRoutes(
  service: PlaylistService,
  authService: AuthService,
): Router {
  const router = Router();
  const controller = createPlaylistController(service);

  router.get(
    "/",
    createOptionalAuthentication(authService),
    validateQuery(CatalogQuerySchema, controller.list),
  );
  router.post(
    "/",
    createRequiredAuthentication(authService),
    validateBody(PlaylistCreateSchema, controller.create),
  );
  router.get(
    "/:playlistId",
    createOptionalAuthentication(authService),
    validateParams(PlaylistParamsSchema, controller.get),
  );
  router.patch(
    "/:playlistId",
    createRequiredAuthentication(authService),
    validateParamsAndBody(PlaylistParamsSchema, PlaylistPatchSchema, controller.update),
  );
  router.delete(
    "/:playlistId",
    createRequiredAuthentication(authService),
    validateParams(PlaylistParamsSchema, controller.delete),
  );
  router.get(
    "/:playlistId/tracks",
    createOptionalAuthentication(authService),
    validateParamsAndQuery(
      PlaylistParamsSchema,
      CatalogQuerySchema,
      controller.tracks,
    ),
  );
  router.post(
    "/:playlistId/tracks",
    createRequiredAuthentication(authService),
    validateParamsAndBody(
      PlaylistParamsSchema,
      PlaylistAddTracksSchema,
      controller.addTracks,
    ),
  );
  router.delete(
    "/:playlistId/tracks/:trackId",
    createRequiredAuthentication(authService),
    validateParams(PlaylistTrackParamsSchema, controller.removeTrack),
  );
  router.put(
    "/:playlistId/order",
    createRequiredAuthentication(authService),
    validateParamsAndBody(
      PlaylistParamsSchema,
      PlaylistOrderSchema,
      controller.reorder,
    ),
  );
  router.get(
    "/:playlistId/members",
    createRequiredAuthentication(authService),
    validateParams(PlaylistParamsSchema, controller.members),
  );
  router.post(
    "/:playlistId/members",
    createRequiredAuthentication(authService),
    validateParamsAndBody(
      PlaylistParamsSchema,
      PlaylistMemberInviteSchema,
      controller.inviteMember,
    ),
  );
  router.put(
    "/:playlistId/members/:userId",
    createRequiredAuthentication(authService),
    validateParamsAndBody(
      PlaylistMemberParamsSchema,
      PlaylistMemberUpdateSchema,
      controller.setMemberRole,
    ),
  );
  router.delete(
    "/:playlistId/members/:userId",
    createRequiredAuthentication(authService),
    validateParams(PlaylistMemberParamsSchema, controller.removeMember),
  );

  return router;
}
