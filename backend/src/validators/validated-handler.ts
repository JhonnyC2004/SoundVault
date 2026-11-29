import type { NextFunction, Request, RequestHandler, Response } from "express";
import { z } from "zod";

import { HttpError } from "../errors/http-error.js";

type ValidatedController<Input> = (
  input: Input,
  request: Request,
  response: Response,
  next: NextFunction,
) => void | Promise<void>;

type Inferred<Schema extends z.ZodType> = z.infer<Schema>;

export function validateBody<Schema extends z.ZodType>(
  schema: Schema,
  controller: ValidatedController<z.infer<Schema>>,
): RequestHandler {
  return async (request, response, next) => {
    const result = schema.safeParse(request.body);
    if (!result.success) {
      throw new HttpError(400, "VALIDATION_ERROR", "Solicitud no válida.");
    }
    await controller(result.data, request, response, next);
  };
}

export function validateQuery<Schema extends z.ZodType>(
  schema: Schema,
  controller: ValidatedController<z.infer<Schema>>,
): RequestHandler {
  return async (request, response, next) => {
    const result = schema.safeParse(request.query);
    if (!result.success) {
      throw new HttpError(400, "VALIDATION_ERROR", "Solicitud no válida.");
    }
    await controller(result.data, request, response, next);
  };
}

export function validateParams<Schema extends z.ZodType>(
  schema: Schema,
  controller: ValidatedController<z.infer<Schema>>,
): RequestHandler {
  return async (request, response, next) => {
    const result = schema.safeParse(request.params);
    if (!result.success) {
      throw new HttpError(400, "VALIDATION_ERROR", "Solicitud no válida.");
    }
    await controller(result.data, request, response, next);
  };
}

export function validateParamsAndQuery<
  ParamsSchema extends z.ZodType,
  QuerySchema extends z.ZodType,
>(
  paramsSchema: ParamsSchema,
  querySchema: QuerySchema,
  controller: ValidatedController<{
    params: Inferred<ParamsSchema>;
    query: Inferred<QuerySchema>;
  }>,
): RequestHandler {
  return async (request, response, next) => {
    const params = paramsSchema.safeParse(request.params);
    const query = querySchema.safeParse(request.query);
    if (!params.success || !query.success) {
      throw new HttpError(400, "VALIDATION_ERROR", "Solicitud no válida.");
    }
    await controller({ params: params.data, query: query.data }, request, response, next);
  };
}

export function validateParamsAndBody<
  ParamsSchema extends z.ZodType,
  BodySchema extends z.ZodType,
>(
  paramsSchema: ParamsSchema,
  bodySchema: BodySchema,
  controller: ValidatedController<{
    params: Inferred<ParamsSchema>;
    body: Inferred<BodySchema>;
  }>,
): RequestHandler {
  return async (request, response, next) => {
    const params = paramsSchema.safeParse(request.params);
    const body = bodySchema.safeParse(request.body);
    if (!params.success || !body.success) {
      throw new HttpError(400, "VALIDATION_ERROR", "Solicitud no válida.");
    }
    await controller({ params: params.data, body: body.data }, request, response, next);
  };
}
