import type { Request, Response } from "express";

import { authenticatedUserId } from "./authenticated-user.js";
import type { FavoriteService } from "../services/favorite-service.js";
import type { CatalogQuery } from "../validators/catalog-schemas.js";
import type { FavoriteTrackParams } from "../validators/favorites-schemas.js";

export function createFavoriteController(service: FavoriteService) {
  return {
    list: async (
      query: CatalogQuery,
      _request: Request,
      response: Response,
    ): Promise<void> => {
      response.status(200).json(
        await service.list(authenticatedUserId(response), query),
      );
    },
    add: async (
      params: FavoriteTrackParams,
      _request: Request,
      response: Response,
    ): Promise<void> => {
      await service.add(authenticatedUserId(response), params.trackId);
      response.status(204).end();
    },
    remove: async (
      params: FavoriteTrackParams,
      _request: Request,
      response: Response,
    ): Promise<void> => {
      await service.remove(authenticatedUserId(response), params.trackId);
      response.status(204).end();
    },
  };
}
