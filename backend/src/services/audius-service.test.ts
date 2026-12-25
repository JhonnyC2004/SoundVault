import { describe, expect, it, vi } from "vitest";

import { AudiusService } from "./audius-service.js";

const SAMPLE_TRACK = {
  id: "XMdykO",
  title: "La Malondra",
  duration: 206.4,
  is_downloadable: true,
  is_stream_gated: false,
  genre: "Electronic",
  permalink: "/mizterbonezz/la-malondra",
  artwork: {
    "480x480": "https://cdn.example/480.jpg",
  },
  user: {
    name: "Mizter Bonezz",
  },
};

const NON_DOWNLOADABLE_TRACK = {
  ...SAMPLE_TRACK,
  id: "YmJWK",
  title: "Solo Stream",
  is_downloadable: false,
};

describe("AudiusService", () => {
  it("maps search results and filters strictly by is_downloadable when requested", async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(JSON.stringify({ data: [SAMPLE_TRACK, NON_DOWNLOADABLE_TRACK] }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );
    const service = new AudiusService(fetcher);

    const results = await service.search("electronic", 10, true);
    expect(results).toHaveLength(1);
    expect(results[0]).toMatchObject({
      id: "XMdykO",
      artist: "Mizter Bonezz",
      durationSeconds: 206,
      isDownloadable: true,
      artworkUrl: "https://cdn.example/480.jpg",
    });
  });

  it("blocks direct downloads when the artist disabled downloads", async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(JSON.stringify({ data: NON_DOWNLOADABLE_TRACK }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );
    const service = new AudiusService(fetcher);

    await expect(service.openAudioResponse("YmJWK", "download"))
      .rejects.toMatchObject({ statusCode: 403, code: "DOWNLOAD_NOT_ALLOWED" });
  });
});
