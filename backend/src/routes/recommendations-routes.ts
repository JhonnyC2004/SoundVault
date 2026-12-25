import { Router } from "express";

import { createRecommendationsController } from "../controllers/recommendations-controller.js";
import { createOptionalAuthentication } from "../middleware/authentication.js";
import type { AuthService } from "../services/auth-service.js";
import type { RecommendationsService } from "../services/recommendations-service.js";

export function createRecommendationsRoutes(
  recommendationsService: RecommendationsService,
  authService: AuthService,
): Router {
  const router = Router();
  const controller = createRecommendationsController(recommendationsService);

  router.get(
    "/",
    createOptionalAuthentication(authService),
    controller.discover,
  );
  return router;
}
