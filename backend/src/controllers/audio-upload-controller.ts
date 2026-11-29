import type { Request, Response } from "express";

import { HttpError } from "../errors/http-error.js";
import type { AudioUploadService } from "../services/audio-upload-service.js";

export function createAudioUploadController(uploadService: AudioUploadService) {
  return async (_request: Request, response: Response): Promise<void> => {
    const userId = response.locals.authenticatedUser?.id;
    const upload = response.locals.uploadedAudio;
    if (!userId || !upload) {
      throw new HttpError(500, "INTERNAL_ERROR", "Error interno del servidor.");
    }
    const track = await uploadService.create(userId, upload);
    response.status(201).json({ track });
  };
}
