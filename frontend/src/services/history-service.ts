import { HistoryPageSchema } from "../schemas/history";
import { ApiClient, getApiClient } from "./api-client";

export class HistoryService {
  constructor(private readonly api: ApiClient = getApiClient()) {}

  list(limit = 50, cursor?: string, signal?: AbortSignal) {
    const query = new URLSearchParams({ limit: String(limit) });
    if (cursor) {
      query.set("cursor", cursor);
    }
    return this.api.getJson(
      `/me/history?${query.toString()}`,
      HistoryPageSchema,
      signal,
    );
  }
}

let singleton: HistoryService | undefined;

export function getHistoryService(): HistoryService {
  singleton ??= new HistoryService();
  return singleton;
}
