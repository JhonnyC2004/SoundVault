import type { Request, Response } from "express";

import type { TrackService } from "../services/track-service.js";
import type { TracksQuery } from "../validators/tracks-schemas.js";

export function createTrackController(trackService: TrackService) {
  return {
    list: async (query: TracksQuery, _request: Request, response: Response): Promise<void> => {
      const page = await trackService.list(
        query.limit,
        query.cursor,
        response.locals.authenticatedUser?.id,
      );
      response.status(200).json(page);
    },
  };
}
