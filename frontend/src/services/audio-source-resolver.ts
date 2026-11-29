import { PublicTrackSchema, type PublicTrack } from "../schemas/track";

export class AudioSourceResolver {
  constructor(private readonly apiBaseUrl: string = import.meta.env.VITE_API_BASE_URL) {
    if (!apiBaseUrl) {
      throw new Error("VITE_API_BASE_URL must be configured before resolving audio.");
    }
  }

  resolve(track: PublicTrack): string {
    const parsedTrack = PublicTrackSchema.parse(track);
    const baseUrl = this.apiBaseUrl.replace(/\/+$/, "");
    return new URL(
      `${baseUrl}/tracks/${encodeURIComponent(parsedTrack.id)}/stream`,
    ).toString();
  }
}
