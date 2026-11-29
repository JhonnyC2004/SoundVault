import type { RequestHandler } from "express";

import { HttpError } from "../errors/http-error.js";

const MUTATING_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);

export function createOriginGuard(allowedOrigin: string): RequestHandler {
  return (request, _response, next) => {
    const origin = request.get("Origin");
    if (origin && origin !== allowedOrigin) {
      next(new HttpError(403, "ORIGIN_NOT_ALLOWED", "Origen no autorizado."));
      return;
    }

    if (MUTATING_METHODS.has(request.method) && origin !== allowedOrigin) {
      next(new HttpError(403, "ORIGIN_NOT_ALLOWED", "Origen no autorizado."));
      return;
    }

    next();
  };
}
