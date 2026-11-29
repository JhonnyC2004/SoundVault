import { Router } from "express";

import type { BackendEnvSchema } from "../config/env-schema.js";
import { createAuthController } from "../controllers/auth-controller.js";
import { createRequiredAuthentication } from "../middleware/authentication.js";
import { createRateLimiter } from "../middleware/rate-limiter.js";
import type { AuthService } from "../services/auth-service.js";
import { LoginSchema, RegisterSchema } from "../validators/auth-schemas.js";
import { validateBody } from "../validators/validated-handler.js";
import type { z } from "zod";

type BackendEnvironment = z.infer<typeof BackendEnvSchema>;

export function createAuthRoutes(
  authService: AuthService,
  configuration: BackendEnvironment,
): Router {
  const router = Router();
  const controller = createAuthController(authService, configuration);
  const requireAuthentication = createRequiredAuthentication(authService);

  router.get(
    "/csrf",
    createRateLimiter(
      configuration.RATE_LIMIT_CSRF_MAX,
      configuration.RATE_LIMIT_WINDOW_MS,
    ),
    controller.csrf,
  );
  router.post(
    "/register",
    createRateLimiter(
      configuration.RATE_LIMIT_REGISTER_MAX,
      configuration.RATE_LIMIT_WINDOW_MS,
    ),
    validateBody(RegisterSchema, controller.register),
  );
  router.post(
    "/login",
    createRateLimiter(
      configuration.RATE_LIMIT_LOGIN_MAX,
      configuration.RATE_LIMIT_WINDOW_MS,
    ),
    validateBody(LoginSchema, controller.login),
  );
  router.get("/me", requireAuthentication, controller.me);
  router.post("/logout", requireAuthentication, controller.logout);

  return router;
}
