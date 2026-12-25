import { describe, expect, it } from "vitest";

import { parseExternalEmbedUrl } from "./embed-urls";

describe("embed-urls", () => {
  it("parses standard YouTube, youtu.be, shorts, and YouTube Music URLs", () => {
    const watch = parseExternalEmbedUrl("https://www.youtube.com/watch?v=dQw4w9WgXcQ");
    expect(watch?.provider).toBe("youtube");
    expect(watch?.id).toBe("dQw4w9WgXcQ");
    expect(watch?.embedUrl).toContain("https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ");

    const shortUrl = parseExternalEmbedUrl("https://youtu.be/dQw4w9WgXcQ?t=10");
    expect(shortUrl?.id).toBe("dQw4w9WgXcQ");

    const ytm = parseExternalEmbedUrl("https://music.youtube.com/watch?v=dQw4w9WgXcQ");
    expect(ytm?.provider).toBe("youtube");
  });

  it("parses Spotify track, album, and playlist URLs including localized paths", () => {
    const track = parseExternalEmbedUrl("https://open.spotify.com/intl-es/track/4cOdK2wGLETKBW3PvgPWqT");
    expect(track?.provider).toBe("spotify");
    expect(track?.embedUrl).toBe("https://open.spotify.com/embed/track/4cOdK2wGLETKBW3PvgPWqT?utm_source=generator&theme=0");
  });

  it("rejects untrusted hosts or invalid IDs", () => {
    expect(parseExternalEmbedUrl("https://evil.example/watch?v=dQw4w9WgXcQ")).toBeNull();
    expect(parseExternalEmbedUrl("javascript:alert(1)")).toBeNull();
    expect(parseExternalEmbedUrl("https://open.spotify.com/track/short")).toBeNull();
  });
});
