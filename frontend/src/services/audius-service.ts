import {
  AudiusListResponseSchema,
  type AudiusTrackItem,
} from "../schemas/audius";
import { ApiClient, getApiClient } from "./api-client";

const API_BASE = (import.meta.env.VITE_API_BASE_URL ?? "http://localhost:3000/api").replace(/\/$/, "");

export class AudiusClientService {
  constructor(private readonly api: ApiClient = getApiClient()) {}

  async search(
    query: string,
    onlyDownloadable = false,
    signal?: AbortSignal,
  ): Promise<AudiusTrackItem[]> {
    const params = new URLSearchParams({
      q: query,
      limit: "18",
      ...(onlyDownloadable ? { onlyDownloadable: "true" } : {}),
    });
    const res = await this.api.getJson(
      `/audius/search?${params.toString()}`,
      AudiusListResponseSchema,
      signal,
    );
    return res.items;
  }

  async trending(signal?: AbortSignal): Promise<AudiusTrackItem[]> {
    const res = await this.api.getJson(
      "/audius/trending?limit=12",
      AudiusListResponseSchema,
      signal,
    );
    return res.items;
  }

  streamUrl(trackId: string): string {
    return `${API_BASE}/audius/tracks/${encodeURIComponent(trackId)}/stream`;
  }

  downloadUrl(trackId: string): string {
    return `${API_BASE}/audius/tracks/${encodeURIComponent(trackId)}/download`;
  }
}

let singleton: AudiusClientService | undefined;

export function getAudiusService(): AudiusClientService {
  singleton ??= new AudiusClientService();
  return singleton;
}
