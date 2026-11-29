import { ApiClient, getApiClient } from "./api-client";
import { SearchPageSchema, type SearchType } from "../schemas/search";

export class SearchService {
  constructor(private readonly api: ApiClient = getApiClient()) {}

  search(
    query: string,
    type: SearchType,
    cursor?: string,
    signal?: AbortSignal,
  ) {
    const params = new URLSearchParams({
      q: query,
      type,
      limit: "20",
    });
    if (cursor) {
      params.set("cursor", cursor);
    }
    return this.api.getJson(
      `/search?${params.toString()}`,
      SearchPageSchema,
      signal,
    );
  }
}

let singleton: SearchService | undefined;

export function getSearchService(): SearchService {
  singleton ??= new SearchService();
  return singleton;
}
