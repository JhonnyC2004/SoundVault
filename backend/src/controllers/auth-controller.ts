import { randomBytes } from "node:crypto";
import type { CookieOptions, Request, Response } from "express";

import type { BackendEnvSchema } from "../config/env-schema.js";
import { HttpError } from "../errors/http-error.js";
import { CSRF_COOKIE_NAME } from "../middleware/csrf.js";
import { SESSION_COOKIE_NAME } from "../middleware/authentication.js";
import type { AuthService } from "../services/auth-service.js";
import type { LoginInput, RegisterInput } from "../validators/auth-schemas.js";
import type { z } from "zod";

type BackendEnvironment = z.infer<typeof BackendEnvSchema>;

function sessionCookieOptions(configuration: BackendEnvironment): CookieOptions {
  return {
    httpOnly: true,
    secure: configuration.NODE_ENV === "production",
    sameSite: "lax",
    path: "/api",
  };
}

function csrfCookieOptions(configuration: BackendEnvironment): CookieOptions {
  return {
    httpOnly: false,
    secure: configuration.NODE_ENV === "production",
    sameSite: "lax",
    path: "/api",
  };
}

export function createAuthController(
  authService: AuthService,
  configuration: BackendEnvironment,
) {
  return {
    csrf: (_request: Request, response: Response): void => {
      const csrfToken = randomBytes(32).toString("base64url");
      response.cookie(CSRF_COOKIE_NAME, csrfToken, {
        ...csrfCookieOptions(configuration),
        maxAge: configuration.SESSION_TTL_SECONDS * 1000,
      });
      response.status(200).json({ csrfToken });
    },

    register: async (input: RegisterInput, _request: Request, response: Response): Promise<void> => {
      const result = await authService.register(input);
      response.cookie(SESSION_COOKIE_NAME, result.token, {
        ...sessionCookieOptions(configuration),
        maxAge: configuration.SESSION_TTL_SECONDS * 1000,
      });
      response.status(201).json({ user: result.user });
    },

    login: async (input: LoginInput, _request: Request, response: Response): Promise<void> => {
      const result = await authService.login(input);
      response.cookie(SESSION_COOKIE_NAME, result.token, {
        ...sessionCookieOptions(configuration),
        maxAge: configuration.SESSION_TTL_SECONDS * 1000,
      });
      response.status(200).json({ user: result.user });
    },

    me: (_request: Request, response: Response): void => {
      const user = response.locals.authenticatedUser;
      if (!user) {
        throw new HttpError(401, "UNAUTHENTICATED", "Sesión no válida.");
      }
      response.status(200).json({ user });
    },

    logout: (_request: Request, response: Response): void => {
      response.clearCookie(SESSION_COOKIE_NAME, sessionCookieOptions(configuration));
      response.clearCookie(CSRF_COOKIE_NAME, csrfCookieOptions(configuration));
      response.status(204).end();
    },
  };
}
