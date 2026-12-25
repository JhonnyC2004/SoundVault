import { PublicTrackSchema, type PublicTrack } from "../schemas/track";
import { getOfflineStorage, OfflineStorageError } from "./offline-storage";
import type { OfflineStorage } from "./offline-storage";

export interface ResolvedAudioSource {
  url: string;
  kind: "network" | "offline";
  release?: () => void;
}

export class AudioSourceResolver {
  constructor(
    private readonly apiBaseUrl: string = import.meta.env.VITE_API_BASE_URL,
    private readonly offlineStorage: Pick<OfflineStorage, "getVerifiedAudio" | "getTrackSnapshot"> = getOfflineStorage(),
    private readonly isOnline: () => boolean = () => (
      typeof navigator === "undefined" || navigator.onLine !== false
    ),
    private readonly createObjectUrl: (blob: Blob) => string = (blob) => URL.createObjectURL(blob),
    private readonly revokeObjectUrl: (url: string) => void = (url) => URL.revokeObjectURL(url),
  ) {}

  async resolve(track: PublicTrack): Promise<ResolvedAudioSource> {
    const parsedTrack = PublicTrackSchema.parse(track);
    if (!this.isOnline()) {
      return this.resolveOffline(parsedTrack);
    }
    return this.resolveNetwork(parsedTrack);
  }

  resolveNetwork(trackInput: PublicTrack): ResolvedAudioSource {
    const track = PublicTrackSchema.parse(trackInput);
    return { url: this.streamUrl(track.id), kind: "network" };
  }

  async resolveOffline(trackInput: PublicTrack): Promise<ResolvedAudioSource> {
    const track = PublicTrackSchema.parse(trackInput);
    const blob = await this.offlineStorage.getVerifiedAudio(track.id);
    if (!blob) {
      throw new OfflineStorageError(
        "OFFLINE_TRACK_UNAVAILABLE",
        "This track is not available for offline playback.",
      );
    }
    const url = this.createObjectUrl(blob);
    return {
      url,
      kind: "offline",
      release: () => this.revokeObjectUrl(url),
    };
  }

  async getOfflineTrack(trackId: string): Promise<PublicTrack | null> {
    const track = await this.offlineStorage.getTrackSnapshot(trackId);
    return track ? PublicTrackSchema.parse(track) : null;
  }

  isCurrentlyOnline(): boolean {
    return this.isOnline();
  }

  private streamUrl(trackId: string): string {
    if (!this.apiBaseUrl) {
      throw new Error("VITE_API_BASE_URL must be configured before resolving audio.");
    }
    const baseUrl = this.apiBaseUrl.replace(/\/+$/, "");
    return new URL(
      `${baseUrl}/tracks/${encodeURIComponent(trackId)}/stream`,
    ).toString();
  }
}
