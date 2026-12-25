import { ApiClient, getApiClient } from "./api-client";
import {
  ExternalSearchPageSchema,
  type ExternalSearchSource,
} from "../schemas/external-search";

export class ExternalSearchService {
  constructor(private readonly api: ApiClient = getApiClient()) {}

  search(query: string, source: ExternalSearchSource, signal?: AbortSignal) {
    const params = new URLSearchParams({
      q: query,
      source,
      limit: "10",
    });
    return this.api.getJson(
      `/search/external?${params.toString()}`,
      ExternalSearchPageSchema,
      signal,
    );
  }
}

let singleton: ExternalSearchService | undefined;

export function getExternalSearchService(): ExternalSearchService {
  singleton ??= new ExternalSearchService();
  return singleton;
}
