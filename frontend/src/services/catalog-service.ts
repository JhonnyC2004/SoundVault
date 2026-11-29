import { z } from "zod";

import { PublicTrackSchema } from "../schemas/track";
import { ApiClient, getApiClient } from "./api-client";

const TrackPageSchema = z.object({
  items: z.array(PublicTrackSchema),
  nextCursor: z.string().nullable(),
}).strict();

export class CatalogService {
  constructor(private readonly api: ApiClient = getApiClient()) {}

  async listTracks(signal?: AbortSignal): Promise<z.infer<typeof TrackPageSchema>["items"]> {
    const page = await this.api.getJson(
      "/tracks?limit=100",
      TrackPageSchema,
      signal,
    );
    return page.items;
  }
}

let singleton: CatalogService | undefined;

export function getCatalogService(): CatalogService {
  singleton ??= new CatalogService();
  return singleton;
}
