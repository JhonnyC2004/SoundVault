import type { NextFunction, Request, Response } from "express";

import type { AudioStreamService } from "../services/audio-stream-service.js";
import type { TrackParams } from "../validators/catalog-schemas.js";

interface DisconnectRequest {
  once(event: "aborted", listener: () => void): unknown;
}

interface DisconnectResponse {
  once(event: "close", listener: () => void): unknown;
  writableEnded: boolean;
}

export function attachStreamCancellation(
  audio: NodeJS.ReadableStream & { destroy(): void },
  request: DisconnectRequest,
  response: DisconnectResponse,
): void {
  const closeIfDisconnected = (): void => {
    if (!response.writableEnded) {
      audio.destroy();
    }
  };
  request.once("aborted", closeIfDisconnected);
  response.once("close", closeIfDisconnected);
}

export function createAudioStreamController(streamService: AudioStreamService) {
  return async (
    params: TrackParams,
    request: Request,
    response: Response,
    next: NextFunction,
  ): Promise<void> => {
    const plan = await streamService.open(
      params.trackId,
      response.locals.authenticatedUser?.id,
      request.get("Range"),
    );

    response.setHeader("Accept-Ranges", "bytes");
    response.setHeader("Cache-Control", "private, no-store");
    response.setHeader("Content-Type", plan.mimeType);
    response.status(plan.statusCode);
    if (plan.contentRange) {
      response.setHeader("Content-Range", plan.contentRange);
    }

    if (plan.statusCode === 416) {
      response.setHeader("Content-Length", "0");
      response.end();
      return;
    }

    const byteLength = plan.range
      ? plan.range.end - plan.range.start + 1
      : plan.totalBytes;
    response.setHeader("Content-Length", String(byteLength));
    const audio = plan.body;
    if (!audio) {
      response.end();
      return;
    }

    attachStreamCancellation(audio, request, response);
    audio.once("error", (error: unknown) => {
      if (!response.headersSent) {
        next(error);
        return;
      }
      console.error(JSON.stringify({
        event: "audio_stream_failed",
        requestId: response.locals.requestId,
        errorType: error instanceof Error ? error.name : "UnknownError",
      }));
      response.destroy();
    });
    audio.pipe(response);
  };
}
