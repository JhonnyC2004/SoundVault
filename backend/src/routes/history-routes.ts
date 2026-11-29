import { Router } from "express";

import { createHistoryController } from "../controllers/history-controller.js";
import { createRequiredAuthentication } from "../middleware/authentication.js";
import type { AuthService } from "../services/auth-service.js";
import type { HistoryService } from "../services/history-service.js";
import {
  HistoryBodySchema,
  HistoryQuerySchema,
} from "../validators/catalog-schemas.js";
import { validateBody, validateQuery } from "../validators/validated-handler.js";

export function createHistoryRoutes(
  historyService: HistoryService,
  authService: AuthService,
): Router {
  const router = Router();
  const controller = createHistoryController(historyService);
  router.use(createRequiredAuthentication(authService));
  router.post("/", validateBody(HistoryBodySchema, controller.create));
  router.get("/", validateQuery(HistoryQuerySchema, controller.list));
  return router;
}
