import { afterEach, describe, expect, it, vi } from "vitest";

import type { ExternalSearchQuery } from "../validators/external-search-schemas.js";
import { ExternalSearchService } from "./external-search-service.js";

const query: ExternalSearchQuery = {
  q: "Primer Resplandor",
  source: "all",
  limit: 10,
};

function response(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("ExternalSearchService", () => {
  it("reports providers that have no server credentials configured", async () => {
    const fetcher = vi.fn<typeof fetch>(async () => {
      throw new Error("Unconfigured providers must not make requests.");
    });
    const result = await new ExternalSearchService({}, fetcher).search(query);

    expect(result).toEqual({
      items: [],
      providers: [
        { source: "youtube", status: "not_configured" },
        { source: "spotify", status: "not_configured" },
      ],
    });
    expect(fetcher).not.toHaveBeenCalled();
  });

  it("maps YouTube search metadata to a safe official video link", async () => {
    const fetcher: typeof fetch = async () => response({
      items: [{
        id: { videoId: "abcdefghijk" },
        snippet: { title: "Song", channelTitle: "Artist" },
      }],
    });
    const result = await new ExternalSearchService(
      { YOUTUBE_API_KEY: "server-key" },
      fetcher,
    ).search({ ...query, source: "youtube" });

    expect(result).toEqual({
      items: [{
        source: "youtube",
        id: "abcdefghijk",
        title: "Song",
        creator: "Artist",
        url: "https://www.youtube.com/watch?v=abcdefghijk",
      }],
      providers: [{ source: "youtube", status: "ready" }],
    });
  });

  it("uses Spotify server credentials and returns only metadata and an official link", async () => {
    const requests: Array<{ url: string; init?: RequestInit }> = [];
    const fetcher: typeof fetch = async (input, init) => {
      const url = String(input);
      requests.push({ url, init });
      if (url === "https://accounts.spotify.com/api/token") {
        return response({ access_token: "temporary-token", expires_in: 3600 });
      }
      return response({
        tracks: {
          items: [{
            id: "1234567890123456789012",
            name: "Song",
            artists: [{ name: "Artist" }],
          }],
        },
      });
    };
    const result = await new ExternalSearchService({
      SPOTIFY_CLIENT_ID: "server-client-id",
      SPOTIFY_CLIENT_SECRET: "server-client-secret",
    }, fetcher).search({ ...query, source: "spotify" });

    expect(requests).toHaveLength(2);
    expect(requests[0]?.init?.method).toBe("POST");
    expect(requests[1]?.url).toContain("type=track");
    expect(new Headers(requests[1]?.init?.headers).get("Authorization"))
      .toBe("Bearer temporary-token");
    expect(result.items[0]).toEqual({
      source: "spotify",
      id: "1234567890123456789012",
      title: "Song",
      creator: "Artist",
      url: "https://open.spotify.com/track/1234567890123456789012",
    });
  });

  it("marks invalid provider responses and network errors unavailable", async () => {
    const invalidFetcher: typeof fetch = async () => response({ items: [{ id: {} }] });
    const invalidResult = await new ExternalSearchService(
      { YOUTUBE_API_KEY: "server-key" },
      invalidFetcher,
    ).search({ ...query, source: "youtube" });

    const failedFetcher: typeof fetch = async () => {
      throw new TypeError("Network unavailable.");
    };
    const failedResult = await new ExternalSearchService(
      { YOUTUBE_API_KEY: "server-key" },
      failedFetcher,
    ).search({ ...query, source: "youtube" });

    expect(invalidResult.providers).toEqual([
      { source: "youtube", status: "unavailable" },
    ]);
    expect(failedResult.providers).toEqual([
      { source: "youtube", status: "unavailable" },
    ]);
    expect(invalidResult.items).toEqual([]);
    expect(failedResult.items).toEqual([]);
  });

  it("keeps successful results when another selected provider is unavailable", async () => {
    const fetcher: typeof fetch = async (input) => {
      if (String(input).startsWith("https://youtube.googleapis.com/")) {
        return response({
          items: [{
            id: { videoId: "abcdefghijk" },
            snippet: { title: "Song", channelTitle: "Artist" },
          }],
        });
      }
      throw new TypeError("Spotify is unreachable.");
    };
    const result = await new ExternalSearchService({
      YOUTUBE_API_KEY: "server-key",
      SPOTIFY_CLIENT_ID: "server-client-id",
      SPOTIFY_CLIENT_SECRET: "server-client-secret",
    }, fetcher).search(query);

    expect(result.providers).toEqual([
      { source: "youtube", status: "ready" },
      { source: "spotify", status: "unavailable" },
    ]);
    expect(result.items).toHaveLength(1);
    expect(result.items[0]?.source).toBe("youtube");
  });
});
