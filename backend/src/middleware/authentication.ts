import type { RequestHandler } from "express";

import { HttpError } from "../errors/http-error.js";
import type { PublicUser } from "../types/public-user.js";
import type { AuthService } from "../services/auth-service.js";

export const SESSION_COOKIE_NAME = "soundvault_session";

async function findSessionUser(
  token: unknown,
  authService: AuthService,
): Promise<PublicUser | undefined> {
  if (token === undefined) {
    return undefined;
  }
  if (typeof token !== "string") {
    throw new HttpError(401, "UNAUTHENTICATED", "Sesión no válida.");
  }

  const user = await authService.authenticate(token);
  if (!user) {
    throw new HttpError(401, "UNAUTHENTICATED", "Sesión no válida.");
  }
  return user;
}

export function createOptionalAuthentication(authService: AuthService): RequestHandler {
  return async (request, response, next) => {
    const user = await findSessionUser(
      request.cookies?.[SESSION_COOKIE_NAME],
      authService,
    );
    if (user) {
      response.locals.authenticatedUser = user;
    }
    next();
  };
}

export function createRequiredAuthentication(authService: AuthService): RequestHandler {
  return async (request, response, next) => {
    const user = await findSessionUser(
      request.cookies?.[SESSION_COOKIE_NAME],
      authService,
    );
    if (!user) {
      throw new HttpError(401, "UNAUTHENTICATED", "Sesión no válida.");
    }
    response.locals.authenticatedUser = user;
    next();
  };
}
