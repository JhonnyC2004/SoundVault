import type { Request, Response } from "express";

import type { LyricsService } from "../services/lyrics-service.js";
import type { TrackParams } from "../validators/catalog-schemas.js";
import type {
  TranslateLyricsQuery,
  UpsertLyricsBody,
} from "../validators/lyrics-schemas.js";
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

    translate: async (
      input: { params: TrackParams; query: TranslateLyricsQuery },
      _request: Request,
      response: Response,
    ): Promise<void> => {
      const userId = response.locals.authenticatedUser?.id;
      const lyrics = await lyricsService.getForTrack(input.params.trackId, userId);
      const sourceLines = lyrics.content
        .split(/\r?\n/)
        .map((line) => line.replace(/\[\d{1,2}:\d{2}(?:[.:]\d{1,3})?\]/g, "").replace(/<\d{1,2}:\d{2}(?:[.:]\d{1,3})?>/g, "").trim())
        .filter((line) => line.length > 0 && !/^\[offset:/i.test(line));
      const translated = await lyricsService.translateForTrack(
        input.params.trackId,
        userId,
        input.query.lang,
        sourceLines,
      );
      response.status(200).json(translated);
    },
  };
}
