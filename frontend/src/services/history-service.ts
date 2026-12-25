import { z } from "zod";

import { HistoryPageSchema } from "../schemas/history";
import { ApiClient, ApiRequestError, getApiClient } from "./api-client";
import { getAuthService, type AuthService } from "./auth-service";

const HistoryResponseSchema = z.object({
  id: z.string().uuid(),
  playedAt: z.string().datetime(),
}).strict();

export class HistoryService {
  constructor(
    private readonly api: ApiClient = getApiClient(),
    private readonly auth: Pick<AuthService, "isAuthenticated" | "markUnauthenticated"> = getAuthService(),
  ) {}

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

  async record(trackId: string): Promise<boolean> {
    if (!(await this.auth.isAuthenticated())) {
      return false;
    }

    try {
      await this.api.postJson("/me/history", {
        id: crypto.randomUUID(),
        trackId,
        progressMs: 0,
      }, HistoryResponseSchema);
      return true;
    } catch (error: unknown) {
      if (error instanceof ApiRequestError && error.status === 401) {
        this.auth.markUnauthenticated();
        return false;
      }
      throw error;
    }
  }
}

let singleton: HistoryService | undefined;

export function getHistoryService(): HistoryService {
  singleton ??= new HistoryService();
  return singleton;
}
