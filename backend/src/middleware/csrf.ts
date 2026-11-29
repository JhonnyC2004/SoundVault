import { timingSafeEqual } from "node:crypto";
import type { RequestHandler } from "express";

import { HttpError } from "../errors/http-error.js";

export const CSRF_COOKIE_NAME = "csrf_token";
export const CSRF_HEADER_NAME = "X-CSRF-Token";

const MUTATING_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);

function tokensMatch(cookieToken: unknown, headerToken: string | undefined): boolean {
  if (
    typeof cookieToken !== "string"
    || !headerToken
    || cookieToken.length > 128
    || headerToken.length > 128
  ) {
    return false;
  }

  const cookieBuffer = Buffer.from(cookieToken);
  const headerBuffer = Buffer.from(headerToken);
  return cookieBuffer.length === headerBuffer.length
    && timingSafeEqual(cookieBuffer, headerBuffer);
}

export const csrfProtection: RequestHandler = (request, _response, next) => {
  if (!MUTATING_METHODS.has(request.method)) {
    next();
    return;
  }

  const cookieToken: unknown = request.cookies?.[CSRF_COOKIE_NAME];
  if (!tokensMatch(cookieToken, request.get(CSRF_HEADER_NAME))) {
    next(new HttpError(403, "CSRF_INVALID", "Token CSRF no válido."));
    return;
  }

  next();
};
