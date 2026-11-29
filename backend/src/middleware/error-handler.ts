import { ZodError } from "zod";
import type { ErrorRequestHandler } from "express";

import { HttpError } from "../errors/http-error.js";

export const errorHandler: ErrorRequestHandler = (error: unknown, _request, response, next) => {
  if (response.headersSent) {
    next(error);
    return;
  }

  if (error instanceof HttpError) {
    response.status(error.statusCode).json({
      error: {
        code: error.code,
        message: error.message,
        requestId: response.locals.requestId,
      },
    });
    return;
  }

  if (error instanceof ZodError) {
    response.status(400).json({
      error: {
        code: "VALIDATION_ERROR",
        message: "Solicitud no válida.",
        requestId: response.locals.requestId,
      },
    });
    return;
  }

  if (
    typeof error === "object"
    && error !== null
    && "status" in error
    && error.status === 400
  ) {
    response.status(400).json({
      error: {
        code: "VALIDATION_ERROR",
        message: "Solicitud no válida.",
        requestId: response.locals.requestId,
      },
    });
    return;
  }

  console.error(JSON.stringify({
    event: "request_failed",
    requestId: response.locals.requestId,
    errorType: error instanceof Error ? error.name : "UnknownError",
  }));
  response.status(500).json({
    error: {
      code: "INTERNAL_ERROR",
      message: "Error interno del servidor.",
      requestId: response.locals.requestId,
    },
  });
};
