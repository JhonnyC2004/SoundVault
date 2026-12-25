import { Router } from "express";

import { createAudioStreamController } from "../controllers/audio-stream-controller.js";
import { createAudioUploadController } from "../controllers/audio-upload-controller.js";
import { createLyricsController } from "../controllers/lyrics-controller.js";
import { createRecommendationsController } from "../controllers/recommendations-controller.js";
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
import type { LyricsService } from "../services/lyrics-service.js";
import type { RecommendationsService } from "../services/recommendations-service.js";
import type { TrackService } from "../services/track-service.js";
import { createMultipartUploadParser } from "../validators/upload-multipart.js";
import { TrackParamsSchema } from "../validators/catalog-schemas.js";
import {
  TranslateLyricsQuerySchema,
  UpsertLyricsBodySchema,
} from "../validators/lyrics-schemas.js";
import { TracksQuerySchema } from "../validators/tracks-schemas.js";
import {
  validateParams,
  validateParamsAndBody,
  validateParamsAndQuery,
  validateQuery,
} from "../validators/validated-handler.js";

export function createTrackRoutes(
  trackService: TrackService,
  authService: AuthService,
  streamService: AudioStreamService,
  uploadService: AudioUploadService,
  configuration: BackendEnvironment,
  lyricsService?: LyricsService,
  recommendationsService?: RecommendationsService,
): Router {
  const router = Router();
  const controller = createTrackController(trackService);
  const streamController = createAudioStreamController(streamService);
  const uploadController = createAudioUploadController(uploadService);
  const lyricsController = lyricsService ? createLyricsController(lyricsService) : null;
  const recommendationsController = recommendationsService
    ? createRecommendationsController(recommendationsService)
    : null;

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
  if (lyricsController) {
    router.get(
      "/:trackId/lyrics/translate",
      createOptionalAuthentication(authService),
      validateParamsAndQuery(TrackParamsSchema, TranslateLyricsQuerySchema, lyricsController.translate),
    );
    router.get(
      "/:trackId/lyrics",
      createOptionalAuthentication(authService),
      validateParams(TrackParamsSchema, lyricsController.get),
    );
    router.put(
      "/:trackId/lyrics",
      createRequiredAuthentication(authService),
      validateParamsAndBody(TrackParamsSchema, UpsertLyricsBodySchema, lyricsController.upsert),
    );
    router.delete(
      "/:trackId/lyrics",
      createRequiredAuthentication(authService),
      validateParams(TrackParamsSchema, lyricsController.remove),
    );
  }
  if (recommendationsController) {
    router.get(
      "/:trackId/radio",
      createOptionalAuthentication(authService),
      validateParams(TrackParamsSchema, recommendationsController.radio),
    );
  }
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
