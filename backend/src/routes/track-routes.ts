import { Router } from "express";

import { createAudioStreamController } from "../controllers/audio-stream-controller.js";
import { createAudioUploadController } from "../controllers/audio-upload-controller.js";
import { createTrackController } from "../controllers/track-controller.js";
import {
  createOptionalAuthentication,
  createRequiredAuthentication,
} from "../middleware/authentication.js";
import { createRateLimiter } from "../middleware/rate-limiter.js";
import type { BackendEnvironment } from "../config/env-schema.js";
import type { AuthService } from "../services/auth-service.js";
import type { AudioStreamService } from "../services/audio-stream-service.js";
import type { AudioUploadService } from "../services/audio-upload-service.js";
import type { TrackService } from "../services/track-service.js";
import { createMultipartUploadParser } from "../validators/upload-multipart.js";
import { TrackParamsSchema } from "../validators/catalog-schemas.js";
import { TracksQuerySchema } from "../validators/tracks-schemas.js";
import { validateParams, validateQuery } from "../validators/validated-handler.js";

export function createTrackRoutes(
  trackService: TrackService,
  authService: AuthService,
  streamService: AudioStreamService,
  uploadService: AudioUploadService,
  configuration: BackendEnvironment,
): Router {
  const router = Router();
  const controller = createTrackController(trackService);
  const streamController = createAudioStreamController(streamService);
  const uploadController = createAudioUploadController(uploadService);

  router.get(
    "/",
    createOptionalAuthentication(authService),
    validateQuery(TracksQuerySchema, controller.list),
  );
  router.get(
    "/:trackId/stream",
    createOptionalAuthentication(authService),
    validateParams(TrackParamsSchema, streamController),
  );
  router.get(
    "/:trackId",
    createOptionalAuthentication(authService),
    validateParams(TrackParamsSchema, controller.get),
  );
  router.post(
    "/",
    createRequiredAuthentication(authService),
    createRateLimiter(configuration.RATE_LIMIT_UPLOAD_MAX, configuration.RATE_LIMIT_WINDOW_MS),
    createMultipartUploadParser(configuration.UPLOAD_MAX_BYTES),
    uploadController,
  );
  return router;
}
