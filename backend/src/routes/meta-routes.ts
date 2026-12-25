import { Router } from "express";

import type { BackendEnvironment } from "../config/env-schema.js";

export const APP_VERSION = "0.1.0";

export function createMetaRoutes(configuration: BackendEnvironment): Router {
  const router = Router();

  router.get("/health", (_request, response) => {
    response.status(200).json({ status: "ok" });
  });

  router.get("/meta/version", (_request, response) => {
    response.status(200).json({
      app: "soundvault",
      version: APP_VERSION,
      storageProvider: configuration.AUDIO_STORAGE_PROVIDER,
      features: {
        audius: true,
        lyrics: true,
        discover: true,
        radio: true,
        externalSearch: Boolean(
          configuration.YOUTUBE_API_KEY
          || (configuration.SPOTIFY_CLIENT_ID && configuration.SPOTIFY_CLIENT_SECRET),
        ),
      },
    });
  });

  return router;
}
