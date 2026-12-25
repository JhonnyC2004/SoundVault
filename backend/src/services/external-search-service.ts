import { Buffer } from "node:buffer";
import { z } from "zod";

import type {
  ExternalSearchItem,
  ExternalSearchQuery,
  ExternalSearchResponse,
} from "../validators/external-search-schemas.js";

interface ExternalSearchConfiguration {
  YOUTUBE_API_KEY?: string;
  SPOTIFY_CLIENT_ID?: string;
  SPOTIFY_CLIENT_SECRET?: string;
}

type ExternalSearchProvider = "youtube" | "spotify";
type ExternalSearchStatus = "ready" | "not_configured" | "unavailable";
type Fetcher = typeof fetch;

const YouTubeResponseSchema = z.object({
  items: z.array(z.object({
    id: z.object({
      videoId: z.string().regex(/^[A-Za-z0-9_-]{11}$/),
    }),
    snippet: z.object({
      title: z.string().trim().min(1).max(500),
      channelTitle: z.string().trim().min(1).max(200),
    }),
  })),
});

const SpotifyTokenResponseSchema = z.object({
  access_token: z.string().min(1),
  expires_in: z.number().int().positive(),
});

const SpotifySearchResponseSchema = z.object({
  tracks: z.object({
    items: z.array(z.object({
      id: z.string().regex(/^[A-Za-z0-9]{22}$/),
      name: z.string().trim().min(1).max(500),
      artists: z.array(z.object({
        name: z.string().trim().min(1).max(200),
      })).min(1),
    })),
  }),
});

class ProviderResponseError extends Error {}

interface ProviderResult {
  items: ExternalSearchItem[];
  source: ExternalSearchProvider;
  status: ExternalSearchStatus;
}

export class ExternalSearchService {
  private spotifyToken: { value: string; expiresAt: number } | undefined;

  constructor(
    private readonly configuration: ExternalSearchConfiguration,
    private readonly fetcher: Fetcher = fetch,
    private readonly timeoutMs = 7_000,
  ) {}

  async search(query: ExternalSearchQuery): Promise<ExternalSearchResponse> {
    const sources: ExternalSearchProvider[] = query.source === "all"
      ? ["youtube", "spotify"]
      : [query.source];
    const results = await Promise.all(
      sources.map((source) => this.searchProvider(source, query.q, query.limit)),
    );
    return {
      items: results.flatMap((result) => result.items),
      providers: results.map(({ source, status }) => ({ source, status })),
    };
  }

  private async searchProvider(
    source: ExternalSearchProvider,
    query: string,
    limit: number,
  ): Promise<ProviderResult> {
    if (source === "youtube" && !this.configuration.YOUTUBE_API_KEY) {
      return { source, status: "not_configured", items: [] };
    }
    if (
      source === "spotify"
      && (!this.configuration.SPOTIFY_CLIENT_ID || !this.configuration.SPOTIFY_CLIENT_SECRET)
    ) {
      return { source, status: "not_configured", items: [] };
    }

    try {
      const items = source === "youtube"
        ? await this.searchYouTube(query, limit)
        : await this.searchSpotify(query, limit);
      return { source, status: "ready", items };
    } catch (error) {
      if (
        error instanceof ProviderResponseError
        || error instanceof TypeError
        || (error instanceof Error && error.name === "AbortError")
      ) {
        return { source, status: "unavailable", items: [] };
      }
      throw error;
    }
  }

  private async searchYouTube(
    query: string,
    limit: number,
  ): Promise<ExternalSearchItem[]> {
    const apiKey = this.configuration.YOUTUBE_API_KEY;
    if (!apiKey) {
      throw new ProviderResponseError("YouTube is not configured.");
    }
    const url = new URL("https://youtube.googleapis.com/youtube/v3/search");
    url.search = new URLSearchParams({
      part: "snippet",
      type: "video",
      q: query,
      maxResults: String(limit),
      key: apiKey,
    }).toString();
    const response = await this.requestJson(url, YouTubeResponseSchema);
    return response.items.map(({ id, snippet }) => ({
      source: "youtube",
      id: id.videoId,
      title: snippet.title,
      creator: snippet.channelTitle,
      url: `https://www.youtube.com/watch?v=${id.videoId}`,
    }));
  }

  private async searchSpotify(
    query: string,
    limit: number,
  ): Promise<ExternalSearchItem[]> {
    const token = await this.getSpotifyToken();
    const url = new URL("https://api.spotify.com/v1/search");
    url.search = new URLSearchParams({
      q: query,
      type: "track",
      limit: String(limit),
    }).toString();
    const response = await this.requestJson(
      url,
      SpotifySearchResponseSchema,
      { headers: { Authorization: `Bearer ${token}` } },
    );
    return response.tracks.items.map((track) => ({
      source: "spotify",
      id: track.id,
      title: track.name,
      creator: track.artists.map((artist) => artist.name).join(", "),
      url: `https://open.spotify.com/track/${track.id}`,
    }));
  }

  private async getSpotifyToken(): Promise<string> {
    if (this.spotifyToken && this.spotifyToken.expiresAt > Date.now() + 30_000) {
      return this.spotifyToken.value;
    }

    const clientId = this.configuration.SPOTIFY_CLIENT_ID;
    const clientSecret = this.configuration.SPOTIFY_CLIENT_SECRET;
    if (!clientId || !clientSecret) {
      throw new ProviderResponseError("Spotify is not configured.");
    }
    const authorization = Buffer.from(`${clientId}:${clientSecret}`).toString("base64");
    const response = await this.requestJson(
      "https://accounts.spotify.com/api/token",
      SpotifyTokenResponseSchema,
      {
        method: "POST",
        headers: {
          Authorization: `Basic ${authorization}`,
          "Content-Type": "application/x-www-form-urlencoded",
        },
        body: "grant_type=client_credentials",
      },
    );
    this.spotifyToken = {
      value: response.access_token,
      expiresAt: Date.now() + response.expires_in * 1000,
    };
    return response.access_token;
  }

  private async requestJson<Schema extends z.ZodType>(
    input: string | URL,
    schema: Schema,
    init: RequestInit = {},
  ): Promise<z.infer<Schema>> {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), this.timeoutMs);
    try {
      const response = await this.fetcher(input, {
        ...init,
        signal: controller.signal,
      });
      if (!response.ok) {
        throw new ProviderResponseError("External provider rejected the request.");
      }
      let payload: unknown;
      try {
        payload = await response.json();
      } catch (error) {
        if (error instanceof SyntaxError) {
          throw new ProviderResponseError("External provider returned invalid JSON.");
        }
        throw error;
      }
      const parsed = schema.safeParse(payload);
      if (!parsed.success) {
        throw new ProviderResponseError("External provider returned invalid data.");
      }
      return parsed.data;
    } finally {
      clearTimeout(timeout);
    }
  }
}
