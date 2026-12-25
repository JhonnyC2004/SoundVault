export type EmbedProvider = "youtube" | "spotify";

export interface ParsedExternalEmbed {
  provider: EmbedProvider;
  id: string;
  embedUrl: string;
  sourceUrl: string;
  title?: string;
  creator?: string;
}

const YOUTUBE_ID_RE = /^[A-Za-z0-9_-]{11}$/;
const SPOTIFY_ID_RE = /^[A-Za-z0-9]{22}$/;
const SPOTIFY_TYPES = new Set(["track", "album", "playlist"]);

export function buildYouTubeEmbedUrl(videoId: string): string {
  if (!YOUTUBE_ID_RE.test(videoId)) {
    throw new TypeError("Invalid YouTube video ID.");
  }
  const url = new URL(`https://www.youtube-nocookie.com/embed/${videoId}`);
  url.searchParams.set("rel", "0");
  url.searchParams.set("autoplay", "1");
  url.searchParams.set("playsinline", "1");
  return url.toString();
}

export function buildSpotifyEmbedUrl(
  type: "track" | "album" | "playlist",
  id: string,
): string {
  if (!SPOTIFY_ID_RE.test(id)) {
    throw new TypeError("Invalid Spotify ID.");
  }
  return `https://open.spotify.com/embed/${type}/${id}?utm_source=generator&theme=0`;
}

/**
 * Safely parses an official YouTube or Spotify URL into an embed descriptor.
 * Returns null for unrecognized or unsupported URLs.
 */
export function parseExternalEmbedUrl(rawInput: string): ParsedExternalEmbed | null {
  const trimmed = rawInput.trim();
  if (!trimmed) {
    return null;
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return null;
  }

  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    return null;
  }

  const host = parsed.hostname.toLowerCase().replace(/^www\./, "");

  // YouTube / YouTube Music / youtu.be
  if (host === "youtu.be") {
    const id = parsed.pathname.split("/").filter(Boolean)[0] ?? "";
    if (YOUTUBE_ID_RE.test(id)) {
      return {
        provider: "youtube",
        id,
        embedUrl: buildYouTubeEmbedUrl(id),
        sourceUrl: `https://www.youtube.com/watch?v=${id}`,
      };
    }
    return null;
  }

  if (host === "youtube.com" || host === "m.youtube.com" || host === "music.youtube.com") {
    const watchId = parsed.searchParams.get("v") ?? "";
    if (YOUTUBE_ID_RE.test(watchId)) {
      return {
        provider: "youtube",
        id: watchId,
        embedUrl: buildYouTubeEmbedUrl(watchId),
        sourceUrl: `https://www.youtube.com/watch?v=${watchId}`,
      };
    }
    const segments = parsed.pathname.split("/").filter(Boolean);
    if ((segments[0] === "shorts" || segments[0] === "embed" || segments[0] === "live") && segments[1]) {
      const id = segments[1];
      if (YOUTUBE_ID_RE.test(id)) {
        return {
          provider: "youtube",
          id,
          embedUrl: buildYouTubeEmbedUrl(id),
          sourceUrl: `https://www.youtube.com/watch?v=${id}`,
        };
      }
    }
    return null;
  }

  // Spotify (track / album / playlist)
  if (host === "open.spotify.com") {
    const segments = parsed.pathname.split("/").filter(Boolean);
    const cleaned = segments[0]?.startsWith("intl-") ? segments.slice(1) : segments;
    const type = cleaned[0];
    const id = cleaned[1];
    if (
      type
      && id
      && SPOTIFY_TYPES.has(type)
      && SPOTIFY_ID_RE.test(id)
    ) {
      const typed = type as "track" | "album" | "playlist";
      return {
        provider: "spotify",
        id,
        embedUrl: buildSpotifyEmbedUrl(typed, id),
        sourceUrl: `https://open.spotify.com/${typed}/${id}`,
      };
    }
  }

  return null;
}
