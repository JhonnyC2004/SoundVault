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
import { TrackRepository } from "./repositories/track-repository.js";
import { AuthService } from "./services/auth-service.js";
import { SessionTokenService } from "./services/session-token-service.js";
import { TrackService } from "./services/track-service.js";
import { createAuthRoutes } from "./routes/auth-routes.js";
import { createTrackRoutes } from "./routes/track-routes.js";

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
  const trackService = new TrackService(new TrackRepository());

  const app = express();
  app.disable("x-powered-by");
  app.use(requestIdMiddleware);
  app.use(createCorsMiddleware(configuration.CORS_ORIGIN));
  app.use(createOriginGuard(configuration.CORS_ORIGIN));
  app.use(express.json({ limit: "32kb", strict: true }));
  app.use(cookieParser());

  const apiRouter = express.Router();
  apiRouter.use(csrfProtection);
  apiRouter.use("/auth", createAuthRoutes(authService, configuration));
  apiRouter.use("/tracks", createTrackRoutes(trackService, authService));
  app.use("/api", apiRouter);
  app.use((_request, _response, next) => {
    next(new HttpError(404, "NOT_FOUND", "Recurso no encontrado."));
  });
  app.use(errorHandler);

  return app;
}
