import type { Request, Response } from "express";

import type { TrackService } from "../services/track-service.js";
import type { TrackParams } from "../validators/catalog-schemas.js";
import type { TracksQuery } from "../validators/tracks-schemas.js";

export function createTrackController(trackService: TrackService) {
  return {
    list: async (query: TracksQuery, _request: Request, response: Response): Promise<void> => {
      const page = await trackService.list(
        query.limit,
        query.cursor,
        response.locals.authenticatedUser?.id,
        { artistId: query.artistId, albumId: query.albumId },
      );
      response.status(200).json(page);
    },
    get: async (
      params: TrackParams,
      _request: Request,
      response: Response,
    ): Promise<void> => {
      const track = await trackService.getById(
        params.trackId,
        response.locals.authenticatedUser?.id,
      );
      response.status(200).json({ track });
    },
  };
}
