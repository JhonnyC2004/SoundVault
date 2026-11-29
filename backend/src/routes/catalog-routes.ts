import { Router } from "express";

import { createCatalogController } from "../controllers/catalog-controller.js";
import { createOptionalAuthentication } from "../middleware/authentication.js";
import type { AuthService } from "../services/auth-service.js";
import type { CatalogService } from "../services/catalog-service.js";
import {
  AlbumParamsSchema,
  ArtistParamsSchema,
  CatalogQuerySchema,
  SearchQuerySchema,
} from "../validators/catalog-schemas.js";
import {
  validateParamsAndQuery,
  validateQuery,
} from "../validators/validated-handler.js";

export function createCatalogRoutes(
  catalogService: CatalogService,
  authService: AuthService,
): Router {
  const router = Router();
  const controller = createCatalogController(catalogService);

  router.get(
    "/artists",
    createOptionalAuthentication(authService),
    validateQuery(CatalogQuerySchema, controller.listArtists),
  );
  router.get(
    "/artists/:artistId",
    createOptionalAuthentication(authService),
    validateParamsAndQuery(
      ArtistParamsSchema,
      CatalogQuerySchema,
      controller.getArtist,
    ),
  );
  router.get(
    "/albums",
    createOptionalAuthentication(authService),
    validateQuery(CatalogQuerySchema, controller.listAlbums),
  );
  router.get(
    "/albums/:albumId/tracks",
    createOptionalAuthentication(authService),
    validateParamsAndQuery(
      AlbumParamsSchema,
      CatalogQuerySchema,
      controller.albumTracks,
    ),
  );
  router.get(
    "/search",
    createOptionalAuthentication(authService),
    validateQuery(SearchQuerySchema, controller.search),
  );
  return router;
}
