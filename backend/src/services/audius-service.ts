import { z } from "zod";

import { HttpError } from "../errors/http-error.js";
import type { AudiusTrackItem } from "../validators/audius-schemas.js";

const AUDIUS_API_BASE = "https://api.audius.co/v1";
const APP_NAME = "soundvault";
const REQUEST_TIMEOUT_MS = 10_000;

const RawAudiusArtworkSchema = z.object({
  "150x150": z.string().url().optional(),
  "480x480": z.string().url().optional(),
  "1000x1000": z.string().url().optional(),
}).passthrough();

const RawAudiusTrackSchema = z.object({
  id: z.string().regex(/^[A-Za-z0-9]{4,16}$/),
  title: z.string().trim().min(1).max(500),
  duration: z.number().finite().nonnegative().optional(),
  is_downloadable: z.boolean().optional(),
  is_stream_gated: z.boolean().optional(),
  genre: z.string().trim().optional().nullable(),
  permalink: z.string().trim().optional().nullable(),
  artwork: RawAudiusArtworkSchema.nullable().optional(),
  user: z.object({
    name: z.string().trim().min(1).max(200),
  }).passthrough(),
}).passthrough();

const RawAudiusListResponseSchema = z.object({
  data: z.array(RawAudiusTrackSchema),
}).passthrough();

const RawAudiusSingleResponseSchema = z.object({
  data: RawAudiusTrackSchema,
}).passthrough();

function mapTrack(raw: z.infer<typeof RawAudiusTrackSchema>): AudiusTrackItem {
  const artworkUrl = raw.artwork?.["480x480"]
    ?? raw.artwork?.["1000x1000"]
    ?? raw.artwork?.["150x150"]
    ?? null;
  const permalink = raw.permalink
    ? (raw.permalink.startsWith("http") ? raw.permalink : `https://audius.co${raw.permalink}`)
    : null;
  return {
    id: raw.id,
    title: raw.title,
    artist: raw.user.name,
    durationSeconds: Math.round(raw.duration ?? 0),
    artworkUrl,
    isDownloadable: Boolean(raw.is_downloadable) && !raw.is_stream_gated,
    genre: raw.genre ?? null,
    permalink,
  };
}

export class AudiusService {
  constructor(private readonly fetcher: typeof fetch = fetch) {}

  async search(
    query: string,
    limit: number,
    onlyDownloadable = false,
  ): Promise<AudiusTrackItem[]> {
    const url = new URL(`${AUDIUS_API_BASE}/tracks/search`);
    url.searchParams.set("query", query);
    url.searchParams.set("app_name", APP_NAME);
    url.searchParams.set("limit", String(onlyDownloadable ? Math.min(30, limit * 2) : limit));
    if (onlyDownloadable) {
      url.searchParams.set("only_downloadable", "true");
    }

    const payload = await this.fetchJson(url, RawAudiusListResponseSchema);
    const tracks = payload.data
      .filter((track) => !track.is_stream_gated)
      .map(mapTrack);
    const filtered = onlyDownloadable
      ? tracks.filter((track) => track.isDownloadable)
      : tracks;
    return filtered.slice(0, limit);
  }

  async trending(limit: number): Promise<AudiusTrackItem[]> {
    const url = new URL(`${AUDIUS_API_BASE}/tracks/trending`);
    url.searchParams.set("app_name", APP_NAME);
    url.searchParams.set("limit", String(limit));

    const payload = await this.fetchJson(url, RawAudiusListResponseSchema);
    return payload.data
      .filter((track) => !track.is_stream_gated)
      .map(mapTrack)
      .slice(0, limit);
  }

  async getTrack(trackId: string): Promise<AudiusTrackItem> {
    const url = new URL(`${AUDIUS_API_BASE}/tracks/${encodeURIComponent(trackId)}`);
    url.searchParams.set("app_name", APP_NAME);
    const payload = await this.fetchJson(url, RawAudiusSingleResponseSchema);
    if (payload.data.is_stream_gated) {
      throw new HttpError(403, "STREAM_GATED", "Esta pista no está disponible para streaming abierto.");
    }
    return mapTrack(payload.data);
  }

  async openAudioResponse(
    trackId: string,
    mode: "stream" | "download",
    rangeHeader?: string,
  ): Promise<{ response: Response; track: AudiusTrackItem }> {
    const track = await this.getTrack(trackId);
    if (mode === "download" && !track.isDownloadable) {
      throw new HttpError(
        403,
        "DOWNLOAD_NOT_ALLOWED",
        "El artista no habilitó la descarga directa para esta pista.",
      );
    }

    const endpoint = mode === "download" ? "download" : "stream";
    const url = new URL(`${AUDIUS_API_BASE}/tracks/${encodeURIComponent(trackId)}/${endpoint}`);
    url.searchParams.set("app_name", APP_NAME);

    const headers: Record<string, string> = {};
    if (rangeHeader) {
      headers.Range = rangeHeader;
    }

    const response = await this.fetcher(url, {
      method: "GET",
      headers,
      redirect: "follow",
    });

    if (!response.ok || !response.body) {
      throw new HttpError(502, "AUDIUS_UNAVAILABLE", "No se pudo obtener el audio desde Audius.");
    }
    return { response, track };
  }

  private async fetchJson<Schema extends z.ZodType>(
    url: URL,
    schema: Schema,
  ): Promise<z.infer<Schema>> {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
    try {
      const response = await this.fetcher(url, {
        signal: controller.signal,
        headers: { Accept: "application/json" },
      });
      if (!response.ok) {
        throw new HttpError(502, "AUDIUS_UNAVAILABLE", "Audius rechazó la solicitud.");
      }
      const parsed = schema.safeParse(await response.json());
      if (!parsed.success) {
        throw new HttpError(502, "AUDIUS_INVALID_RESPONSE", "Respuesta no válida de Audius.");
      }
      return parsed.data;
    } catch (error: unknown) {
      if (error instanceof HttpError) {
        throw error;
      }
      throw new HttpError(502, "AUDIUS_UNAVAILABLE", "No se pudo conectar con Audius.");
    } finally {
      clearTimeout(timeout);
    }
  }
}
