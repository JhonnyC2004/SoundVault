import { rateLimit } from "express-rate-limit";
import type { RequestHandler } from "express";

export function createRateLimiter(
  limit: number,
  windowMs: number,
): RequestHandler {
  return rateLimit({
    windowMs,
    limit,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    handler: (_request, response) => {
      response.setHeader("Retry-After", String(Math.ceil(windowMs / 1000)));
      response.status(429).json({
        error: {
          code: "RATE_LIMITED",
          message: "Demasiadas solicitudes. Inténtalo más tarde.",
          requestId: response.locals.requestId,
        },
      });
    },
  });
}
