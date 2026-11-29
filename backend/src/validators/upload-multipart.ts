import Busboy from "busboy";
import type { Request, RequestHandler } from "express";
import { createWriteStream } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pipeline } from "node:stream/promises";
import { ZodError } from "zod";

import { HttpError } from "../errors/http-error.js";
import { UploadMetadataSchema } from "./catalog-schemas.js";

interface ParsedMultipart {
  filePath: string;
  fields: Record<string, string>;
}

async function receiveMultipart(
  request: Request,
  temporaryDirectory: string,
  maxBytes: number,
): Promise<ParsedMultipart> {
  let parser: ReturnType<typeof Busboy>;
  try {
    parser = Busboy({
      headers: request.headers,
      limits: {
        files: 1,
        fields: 5,
        parts: 6,
        fieldNameSize: 64,
        fieldSize: 1024,
        fileSize: maxBytes,
      },
    });
  } catch (error: unknown) {
    if (!(error instanceof TypeError)) {
      throw error;
    }
    throw new HttpError(400, "VALIDATION_ERROR", "Solicitud no válida.");
  }

  return new Promise<ParsedMultipart>((resolve, reject) => {
    const fields = new Map<string, string>();
    const seenFields = new Set<string>();
    const writeTasks: Promise<void>[] = [];
    let filePath: string | undefined;
    let fileCount = 0;
    let failure: unknown;
    let settled = false;

    const fail = (error: unknown): void => {
      failure ??= error;
    };

    const finish = (): void => {
      if (settled) {
        return;
      }
      settled = true;
      void Promise.all(writeTasks).then(() => {
        if (failure) {
          reject(failure);
          return;
        }
        if (fileCount !== 1 || !filePath) {
          reject(new HttpError(400, "VALIDATION_ERROR", "Se requiere un archivo de audio."));
          return;
        }
        resolve({
          filePath,
          fields: Object.fromEntries(fields),
        });
      }, reject);
    };

    parser.on("file", (fieldName, file) => {
      fileCount += 1;
      if (fieldName !== "audio" || fileCount !== 1) {
        fail(new HttpError(400, "VALIDATION_ERROR", "Solicitud no válida."));
        file.resume();
        return;
      }

      filePath = join(temporaryDirectory, "upload");
      file.once("limit", () => {
        fail(new HttpError(413, "PAYLOAD_TOO_LARGE", "El archivo supera el límite permitido."));
      });
      const task = pipeline(file, createWriteStream(filePath, { flags: "wx" }))
        .catch((error: unknown) => {
          fail(error);
        });
      writeTasks.push(task);
    });

    parser.on("field", (fieldName, value, info) => {
      if (info.nameTruncated || info.valueTruncated || seenFields.has(fieldName)) {
        fail(new HttpError(400, "VALIDATION_ERROR", "Solicitud no válida."));
        return;
      }
      seenFields.add(fieldName);
      fields.set(fieldName, value);
    });

    parser.on("filesLimit", () => {
      fail(new HttpError(400, "VALIDATION_ERROR", "Solicitud no válida."));
    });
    parser.on("fieldsLimit", () => {
      fail(new HttpError(400, "VALIDATION_ERROR", "Solicitud no válida."));
    });
    parser.on("partsLimit", () => {
      fail(new HttpError(400, "VALIDATION_ERROR", "Solicitud no válida."));
    });
    parser.once("error", fail);
    parser.once("close", finish);
    request.once("aborted", () => {
      fail(new HttpError(400, "VALIDATION_ERROR", "Solicitud interrumpida."));
      parser.destroy();
    });
    request.pipe(parser);
  });
}

export function createMultipartUploadParser(maxBytes: number): RequestHandler {
  return async (request, response, next) => {
    let temporaryDirectory: string | undefined;
    try {
      if (!request.is("multipart/form-data")) {
        throw new HttpError(400, "VALIDATION_ERROR", "Solicitud no válida.");
      }

      temporaryDirectory = await mkdtemp(join(tmpdir(), "soundvault-upload-"));
      const parsed = await receiveMultipart(request, temporaryDirectory, maxBytes);
      const metadata = UploadMetadataSchema.parse(parsed.fields);
      response.locals.uploadedAudio = {
        temporaryDirectory,
        temporaryPath: parsed.filePath,
        metadata,
      };
      next();
    } catch (error: unknown) {
      if (temporaryDirectory) {
        await rm(temporaryDirectory, { recursive: true, force: true });
      }
      if (error instanceof ZodError) {
        throw new HttpError(400, "VALIDATION_ERROR", "Solicitud no válida.");
      }
      throw error;
    }
  };
}
