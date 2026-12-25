import { Readable } from "node:stream";
import type { ReadableStream as NodeReadableStream } from "node:stream/web";
import type { Request, Response } from "express";

import type { AudiusService } from "../services/audius-service.js";
import type {
  AudiusParams,
  AudiusSearchQuery,
  AudiusTrendingQuery,
} from "../validators/audius-schemas.js";

function sanitizeFileName(name: string): string {
  return name.replace(/[^A-Za-z0-9._ -]+/g, "_").trim().slice(0, 120) || "track";
}

export function createAudiusController(service: AudiusService) {
  const pipeAudio = async (
    trackId: string,
    mode: "stream" | "download",
    request: Request,
    response: Response,
  ): Promise<void> => {
    const { response: upstream, track } = await service.openAudioResponse(
      trackId,
      mode,
      mode === "stream" ? request.get("Range") : undefined,
    );
    const contentType = upstream.headers.get("content-type") ?? "audio/mpeg";
    const contentLength = upstream.headers.get("content-length");
    const contentRange = upstream.headers.get("content-range");
    const acceptRanges = upstream.headers.get("accept-ranges");

    response.status(upstream.status === 206 ? 206 : 200);
    response.setHeader("Content-Type", contentType);
    if (contentLength) {
      response.setHeader("Content-Length", contentLength);
    }
    if (contentRange) {
      response.setHeader("Content-Range", contentRange);
    }
    if (acceptRanges) {
      response.setHeader("Accept-Ranges", acceptRanges);
    }
    if (mode === "download") {
      const fileName = `${sanitizeFileName(`${track.artist} - ${track.title}`)}.mp3`;
      response.setHeader("Content-Disposition", `attachment; filename="${fileName}"`);
    }

    const nodeStream = Readable.fromWeb(upstream.body as unknown as NodeReadableStream);
    response.once("close", () => {
      if (!response.writableEnded) {
        nodeStream.destroy();
      }
    });
    nodeStream.on("error", () => {
      if (!response.writableEnded) {
        response.destroy();
      }
    });
    nodeStream.pipe(response);
  };

  return {
    search: async (
      query: AudiusSearchQuery,
      _request: Request,
      response: Response,
    ): Promise<void> => {
      const items = await service.search(query.q, query.limit, query.onlyDownloadable);
      response.status(200).json({ items });
    },
    trending: async (
      query: AudiusTrendingQuery,
      _request: Request,
      response: Response,
    ): Promise<void> => {
      const items = await service.trending(query.limit);
      response.status(200).json({ items });
    },
    stream: async (
      params: AudiusParams,
      request: Request,
      response: Response,
    ): Promise<void> => {
      await pipeAudio(params.trackId, "stream", request, response);
    },
    download: async (
      params: AudiusParams,
      request: Request,
      response: Response,
    ): Promise<void> => {
      await pipeAudio(params.trackId, "download", request, response);
    },
  };
}
