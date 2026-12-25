import type { Request, Response } from "express";

import type { LyricsService } from "../services/lyrics-service.js";
import type { TrackParams } from "../validators/catalog-schemas.js";
import type { UpsertLyricsBody } from "../validators/lyrics-schemas.js";
import { authenticatedUserId } from "./authenticated-user.js";

export function createLyricsController(lyricsService: LyricsService) {
  return {
    get: async (
      params: TrackParams,
      _request: Request,
      response: Response,
    ): Promise<void> => {
      const lyrics = await lyricsService.getForTrack(
        params.trackId,
        response.locals.authenticatedUser?.id,
      );
      response.status(200).json(lyrics);
    },

    upsert: async (
      input: { params: TrackParams; body: UpsertLyricsBody },
      _request: Request,
      response: Response,
    ): Promise<void> => {
      const userId = authenticatedUserId(response);
      const saved = await lyricsService.upsertForTrack(
        input.params.trackId,
        userId,
        input.body,
      );
      response.status(200).json(saved);
    },

    remove: async (
      params: TrackParams,
      _request: Request,
      response: Response,
    ): Promise<void> => {
      const userId = authenticatedUserId(response);
      await lyricsService.deleteForTrack(params.trackId, userId);
      response.status(204).end();
    },
  };
}
