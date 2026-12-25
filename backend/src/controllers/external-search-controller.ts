import type { Request, Response } from "express";

import type { ExternalSearchService } from "../services/external-search-service.js";
import type { ExternalSearchQuery } from "../validators/external-search-schemas.js";

export function createExternalSearchController(
  externalSearchService: ExternalSearchService,
) {
  return async (
    query: ExternalSearchQuery,
    _request: Request,
    response: Response,
  ): Promise<void> => {
    response.status(200).json(await externalSearchService.search(query));
  };
}
