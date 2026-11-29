import { Router } from "express";

import { createTrackController } from "../controllers/track-controller.js";
import { createOptionalAuthentication } from "../middleware/authentication.js";
import type { AuthService } from "../services/auth-service.js";
import type { TrackService } from "../services/track-service.js";
import { TracksQuerySchema } from "../validators/tracks-schemas.js";
import { validateQuery } from "../validators/validated-handler.js";

export function createTrackRoutes(
  trackService: TrackService,
  authService: AuthService,
): Router {
  const router = Router();
  const controller = createTrackController(trackService);

  router.get(
    "/",
    createOptionalAuthentication(authService),
    validateQuery(TracksQuerySchema, controller.list),
  );
  return router;
}
