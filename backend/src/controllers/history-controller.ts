import type { Request, Response } from "express";

import { HttpError } from "../errors/http-error.js";
import type { HistoryService } from "../services/history-service.js";
import type { HistoryBody, HistoryQuery } from "../validators/catalog-schemas.js";

export function createHistoryController(historyService: HistoryService) {
  return {
    create: async (
      input: HistoryBody,
      _request: Request,
      response: Response,
    ): Promise<void> => {
      const userId = response.locals.authenticatedUser?.id;
      if (!userId) {
        throw new HttpError(401, "UNAUTHENTICATED", "Sesión no válida.");
      }
      const result = await historyService.create(userId, input);
      response.status(result.created ? 201 : 200).json({
        id: result.id,
        playedAt: result.playedAt,
      });
    },
    list: async (
      query: HistoryQuery,
      _request: Request,
      response: Response,
    ): Promise<void> => {
      const userId = response.locals.authenticatedUser?.id;
      if (!userId) {
        throw new HttpError(401, "UNAUTHENTICATED", "Sesión no válida.");
      }
      response.status(200).json(await historyService.list(userId, query));
    },
  };
}
