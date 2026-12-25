import type { Request, Response } from "express";

import type { RecommendationsService } from "../services/recommendations-service.js";
import type { TrackParams } from "../validators/catalog-schemas.js";

export function createRecommendationsController(service: RecommendationsService) {
  return {
    discover: async (
      _request: Request,
      response: Response,
    ): Promise<void> => {
      const payload = await service.getDiscover(response.locals.authenticatedUser?.id);
      response.status(200).json(payload);
    },
    radio: async (
      params: TrackParams,
      _request: Request,
      response: Response,
    ): Promise<void> => {
      const payload = await service.getRadio(
        params.trackId,
        response.locals.authenticatedUser?.id,
      );
      response.status(200).json(payload);
    },
  };
}
