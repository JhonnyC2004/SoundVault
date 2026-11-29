import type { Request, RequestHandler, Response } from "express";
import { z } from "zod";

import { HttpError } from "../errors/http-error.js";

type ValidatedController<Input> = (
  input: Input,
  request: Request,
  response: Response,
) => void | Promise<void>;

export function validateBody<Schema extends z.ZodType>(
  schema: Schema,
  controller: ValidatedController<z.infer<Schema>>,
): RequestHandler {
  return async (request, response) => {
    const result = schema.safeParse(request.body);
    if (!result.success) {
      throw new HttpError(400, "VALIDATION_ERROR", "Solicitud no válida.");
    }
    await controller(result.data, request, response);
  };
}

export function validateQuery<Schema extends z.ZodType>(
  schema: Schema,
  controller: ValidatedController<z.infer<Schema>>,
): RequestHandler {
  return async (request, response) => {
    const result = schema.safeParse(request.query);
    if (!result.success) {
      throw new HttpError(400, "VALIDATION_ERROR", "Solicitud no válida.");
    }
    await controller(result.data, request, response);
  };
}
