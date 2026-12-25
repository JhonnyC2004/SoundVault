import { Router } from "express";

import type { BackendEnvironment } from "../config/env-schema.js";
import { createExternalSearchController } from "../controllers/external-search-controller.js";
import { createRateLimiter } from "../middleware/rate-limiter.js";
import type { ExternalSearchService } from "../services/external-search-service.js";
import { ExternalSearchQuerySchema } from "../validators/external-search-schemas.js";
import { validateQuery } from "../validators/validated-handler.js";

export function createExternalSearchRoutes(
  externalSearchService: ExternalSearchService,
  configuration: BackendEnvironment,
): Router {
  const router = Router();
  router.get(
    "/external",
    createRateLimiter(
      configuration.RATE_LIMIT_EXTERNAL_SEARCH_MAX,
      configuration.RATE_LIMIT_WINDOW_MS,
    ),
    validateQuery(
      ExternalSearchQuerySchema,
      createExternalSearchController(externalSearchService),
    ),
  );
  return router;
}
