import { randomUUID } from "node:crypto";
import { Router } from "express";

import type { BackendEnvironment } from "../config/env-schema.js";
import { createRateLimiter } from "../middleware/rate-limiter.js";
import { FeedbackBodySchema } from "../validators/feedback-schemas.js";
import { validateBody } from "../validators/validated-handler.js";

export function createFeedbackRoutes(configuration: BackendEnvironment): Router {
  const router = Router();

  router.post(
    "/",
    createRateLimiter(10, configuration.RATE_LIMIT_WINDOW_MS),
    validateBody(FeedbackBodySchema, (body, _request, response) => {
      const ticketId = randomUUID();
      console.info(JSON.stringify({
        event: "user_feedback_received",
        ticketId,
        category: body.category,
        hasEmail: Boolean(body.email),
        appVersion: body.appVersion ?? "unknown",
        length: body.message.length,
      }));
      response.status(201).json({
        ticketId,
        status: "received",
      });
    }),
  );

  return router;
}
