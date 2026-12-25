import { describe, expect, it } from "vitest";

import { ApiClient } from "./api-client";
import { ExternalSearchService } from "./external-search-service";

describe("ExternalSearchService", () => {
  it("requests a selected provider and validates official result links", async () => {
    let requestedUrl = "";
    const fetcher: typeof fetch = async (input) => {
      requestedUrl = String(input);
      return new Response(JSON.stringify({
        items: [{
          source: "youtube",
          id: "abcdefghijk",
          title: "Song",
          creator: "Artist",
          url: "https://www.youtube.com/watch?v=abcdefghijk",
        }],
        providers: [{ source: "youtube", status: "ready" }],
      }), { status: 200 });
    };
    const service = new ExternalSearchService(
      new ApiClient("http://localhost:3000/api", fetcher),
    );

    await expect(service.search("a song", "youtube")).resolves.toMatchObject({
      providers: [{ source: "youtube", status: "ready" }],
    });
    expect(requestedUrl).toContain("/search/external?");
    expect(requestedUrl).toContain("q=a+song");
    expect(requestedUrl).toContain("source=youtube");
  });

  it("rejects malformed or non-official provider links", async () => {
    const fetcher: typeof fetch = async () => new Response(JSON.stringify({
      items: [{
        source: "youtube",
        id: "abcdefghijk",
        title: "Song",
        creator: "Artist",
        url: "https://attacker.example/watch?v=abcdefghijk",
      }],
      providers: [{ source: "youtube", status: "ready" }],
    }), { status: 200 });
    const service = new ExternalSearchService(
      new ApiClient("http://localhost:3000/api", fetcher),
    );

    await expect(service.search("a song", "youtube")).rejects.toMatchObject({
      code: "INVALID_RESPONSE",
    });
  });
});
