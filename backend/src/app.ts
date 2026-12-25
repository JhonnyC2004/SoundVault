import cookieParser from "cookie-parser";
import express from "express";
import type { Express } from "express";
import type { z } from "zod";

import { env } from "./config/env.js";
import { BackendEnvSchema } from "./config/env-schema.js";
import { HttpError } from "./errors/http-error.js";
import { errorHandler } from "./middleware/error-handler.js";
import { requestIdMiddleware } from "./middleware/request-id.js";
import { createOriginGuard } from "./middleware/origin-guard.js";
import { csrfProtection } from "./middleware/csrf.js";
import { createCorsMiddleware } from "./middleware/cors.js";
import { PrismaAuthRepository } from "./repositories/auth-repository.js";
import { CatalogRepository } from "./repositories/catalog-repository.js";
import { HistoryRepository } from "./repositories/history-repository.js";
import { PlaylistRepository } from "./repositories/playlist-repository.js";
import { FavoriteRepository } from "./repositories/favorite-repository.js";
import { LyricsRepository } from "./repositories/lyrics-repository.js";
import { RecommendationsRepository } from "./repositories/recommendations-repository.js";
import { TrackRepository } from "./repositories/track-repository.js";
import { AuthService } from "./services/auth-service.js";
import { AudioStreamService } from "./services/audio-stream-service.js";
import { AudioUploadService } from "./services/audio-upload-service.js";
import { AudiusService } from "./services/audius-service.js";
import { CatalogService } from "./services/catalog-service.js";
import { ExternalSearchService } from "./services/external-search-service.js";
import { HistoryService } from "./services/history-service.js";
import { PlaylistService } from "./services/playlist-service.js";
import { FavoriteService } from "./services/favorite-service.js";
import { LyricsService } from "./services/lyrics-service.js";
import { RecommendationsService } from "./services/recommendations-service.js";
import { SessionTokenService } from "./services/session-token-service.js";
import { TrackService } from "./services/track-service.js";
import { createAudioStorage } from "./storage/storage-factory.js";
import { createCatalogRoutes } from "./routes/catalog-routes.js";
import { createAudiusRoutes } from "./routes/audius-routes.js";
import { createExternalSearchRoutes } from "./routes/external-search-routes.js";
import { createAuthRoutes } from "./routes/auth-routes.js";
import { createTrackRoutes } from "./routes/track-routes.js";
import { createHistoryRoutes } from "./routes/history-routes.js";
import { createPlaylistRoutes } from "./routes/playlist-routes.js";
import { createFavoriteRoutes } from "./routes/favorite-routes.js";
import { createFeedbackRoutes } from "./routes/feedback-routes.js";
import { createMetaRoutes } from "./routes/meta-routes.js";
import { createRecommendationsRoutes } from "./routes/recommendations-routes.js";

type BackendEnvironment = z.infer<typeof BackendEnvSchema>;

export function createApp(configuration: BackendEnvironment = env): Express {
  const authRepository = new PrismaAuthRepository();
  const authService = new AuthService(
    authRepository,
    new SessionTokenService({
      secret: configuration.JWT_SECRET,
      issuer: configuration.JWT_ISSUER,
      audience: configuration.JWT_AUDIENCE,
      ttlSeconds: configuration.SESSION_TTL_SECONDS,
    }),
  );
  const trackRepository = new TrackRepository();
  const audioStorage = createAudioStorage(configuration);
  const trackService = new TrackService(trackRepository);
  const catalogService = new CatalogService(new CatalogRepository(), trackService);
  const externalSearchService = new ExternalSearchService({
    YOUTUBE_API_KEY: configuration.YOUTUBE_API_KEY,
    SPOTIFY_CLIENT_ID: configuration.SPOTIFY_CLIENT_ID,
    SPOTIFY_CLIENT_SECRET: configuration.SPOTIFY_CLIENT_SECRET,
  });
  const historyService = new HistoryService(new HistoryRepository(), trackRepository);
  const playlistService = new PlaylistService(
    new PlaylistRepository(),
    trackRepository,
  );
  const favoriteService = new FavoriteService(
    new FavoriteRepository(),
    trackRepository,
  );
  const lyricsService = new LyricsService(new LyricsRepository());
  const audiusService = new AudiusService();
  const recommendationsService = new RecommendationsService(new RecommendationsRepository());
  const streamService = new AudioStreamService(trackRepository, audioStorage);
  const uploadService = new AudioUploadService(trackRepository, audioStorage, configuration);

  const app = express();
  app.disable("x-powered-by");
  app.use(requestIdMiddleware);
  app.use(createCorsMiddleware(configuration.CORS_ORIGIN));
  app.use(createOriginGuard(configuration.CORS_ORIGIN));
  app.use(express.json({ limit: "32kb", strict: true }));
  app.use(cookieParser());

  const apiRouter = express.Router();
  apiRouter.use(csrfProtection);
  apiRouter.use(createMetaRoutes(configuration));
  apiRouter.use("/feedback", createFeedbackRoutes(configuration));
  apiRouter.use("/auth", createAuthRoutes(authService, configuration));
  apiRouter.use(
    "/tracks",
    createTrackRoutes(
      trackService,
      authService,
      streamService,
      uploadService,
      configuration,
      lyricsService,
      recommendationsService,
    ),
  );
  apiRouter.use("/discover", createRecommendationsRoutes(recommendationsService, authService));
  apiRouter.use(createCatalogRoutes(catalogService, authService));
  apiRouter.use("/audius", createAudiusRoutes(audiusService));
  apiRouter.use(
    "/search",
    createExternalSearchRoutes(externalSearchService, configuration),
  );
  apiRouter.use("/me/history", createHistoryRoutes(historyService, authService));
  apiRouter.use("/me/favorites", createFavoriteRoutes(favoriteService, authService));
  apiRouter.use("/playlists", createPlaylistRoutes(playlistService, authService));
  app.use("/api", apiRouter);
  app.use((_request, _response, next) => {
    next(new HttpError(404, "NOT_FOUND", "Recurso no encontrado."));
  });
  app.use(errorHandler);

  return app;
}
