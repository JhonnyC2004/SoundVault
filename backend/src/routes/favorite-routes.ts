import { Router } from "express";

import { createFavoriteController } from "../controllers/favorite-controller.js";
import { createRequiredAuthentication } from "../middleware/authentication.js";
import type { AuthService } from "../services/auth-service.js";
import type { FavoriteService } from "../services/favorite-service.js";
import { CatalogQuerySchema } from "../validators/catalog-schemas.js";
import { FavoriteTrackParamsSchema } from "../validators/favorites-schemas.js";
import {
  validateParams,
  validateQuery,
} from "../validators/validated-handler.js";

export function createFavoriteRoutes(
  service: FavoriteService,
  authService: AuthService,
): Router {
  const router = Router();
  const controller = createFavoriteController(service);
  router.use(createRequiredAuthentication(authService));
  router.get("/", validateQuery(CatalogQuerySchema, controller.list));
  router.put("/:trackId", validateParams(FavoriteTrackParamsSchema, controller.add));
  router.delete("/:trackId", validateParams(FavoriteTrackParamsSchema, controller.remove));
  return router;
}
