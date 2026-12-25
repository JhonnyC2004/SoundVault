import { Router } from "express";

import { createAudiusController } from "../controllers/audius-controller.js";
import type { AudiusService } from "../services/audius-service.js";
import {
  AudiusParamsSchema,
  AudiusSearchQuerySchema,
  AudiusTrendingQuerySchema,
} from "../validators/audius-schemas.js";
import { validateParams, validateQuery } from "../validators/validated-handler.js";

export function createAudiusRoutes(audiusService: AudiusService): Router {
  const router = Router();
  const controller = createAudiusController(audiusService);

  router.get("/search", validateQuery(AudiusSearchQuerySchema, controller.search));
  router.get("/trending", validateQuery(AudiusTrendingQuerySchema, controller.trending));
  router.get("/tracks/:trackId/stream", validateParams(AudiusParamsSchema, controller.stream));
  router.get("/tracks/:trackId/download", validateParams(AudiusParamsSchema, controller.download));

  return router;
}
