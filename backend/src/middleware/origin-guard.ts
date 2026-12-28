import type { RequestHandler } from "express";

import { HttpError } from "../errors/http-error.js";
import { parseAllowedOrigins } from "./cors.js";

const MUTATING_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);

export function createOriginGuard(allowedOrigin: string): RequestHandler {
  const allowed = parseAllowedOrigins(allowedOrigin);
  return (request, _response, next) => {
    const rawOrigin = request.get("Origin");
    const origin = rawOrigin ? rawOrigin.replace(/\/+$/, "") : undefined;
    if (origin && !allowed.has(origin)) {
      next(new HttpError(403, "ORIGIN_NOT_ALLOWED", "Origen no autorizado."));
      return;
    }

    if (MUTATING_METHODS.has(request.method) && (!origin || !allowed.has(origin))) {
      next(new HttpError(403, "ORIGIN_NOT_ALLOWED", "Origen no autorizado."));
      return;
    }

    next();
  };
}
