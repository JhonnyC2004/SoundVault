import type { Response } from "express";

import { HttpError } from "../errors/http-error.js";

export function authenticatedUserId(response: Response): string {
  const user = response.locals.authenticatedUser;
  if (!user) {
    throw new HttpError(401, "UNAUTHENTICATED", "Sesión no válida.");
  }
  return user.id;
}
