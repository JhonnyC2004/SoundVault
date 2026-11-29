import { z } from "zod";

import { PublicTrackSchema } from "../schemas/track";
import { ApiClient, getApiClient } from "./api-client";

const FavoritePageSchema = z.object({
  items: z.array(PublicTrackSchema),
  nextCursor: z.string().nullable(),
}).strict();

export class FavoriteService {
  constructor(private readonly api: ApiClient = getApiClient()) {}

  list(limit = 50, cursor?: string, signal?: AbortSignal) {
    const query = new URLSearchParams({ limit: String(limit) });
    if (cursor) {
      query.set("cursor", cursor);
    }
    return this.api.getJson(
      `/me/favorites?${query.toString()}`,
      FavoritePageSchema,
      signal,
    );
  }

  async add(trackId: string): Promise<void> {
    await this.api.putVoid(`/me/favorites/${encodeURIComponent(trackId)}`, {});
  }

  async remove(trackId: string): Promise<void> {
    await this.api.deleteVoid(`/me/favorites/${encodeURIComponent(trackId)}`);
  }
}

let singleton: FavoriteService | undefined;

export function getFavoriteService(): FavoriteService {
  singleton ??= new FavoriteService();
  return singleton;
}
