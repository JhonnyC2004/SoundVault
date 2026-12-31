import type { PublicTrack } from "../schemas/track";

export type RepeatMode = "off" | "all" | "one";
export type MediaActionName =
  | "play"
  | "pause"
  | "previoustrack"
  | "nexttrack"
  | "seekbackward"
  | "seekforward"
  | "seekto";

export interface MediaActionDetails {
  seekOffset?: number;
  seekTime?: number;
}

export interface MediaSessionPort {
  updateMetadata(metadata: MediaMetadataInit): void;
  setPlaybackState(state: "none" | "paused" | "playing"): void;
  setActionHandler(
    action: MediaActionName,
    handler: ((details: MediaActionDetails) => void) | null,
  ): void;
}

export interface MediaSessionActions {
  play(): void;
  pause(): void;
  previous(): void;
  next(): void;
  seekBy(seconds: number): void;
  seekTo(seconds: number): void;
}

const actionNames: MediaActionName[] = [
  "play",
  "pause",
  "previoustrack",
  "nexttrack",
  "seekbackward",
  "seekforward",
  "seekto",
];

export class MediaSessionController {
  private lastTrackId: string | null = null;
  private lastPlaybackState: "none" | "paused" | "playing" | null = null;

  constructor(
    private readonly port: MediaSessionPort | null,
    actions: MediaSessionActions,
  ) {
    if (!port) {
      return;
    }

    const handlers: Record<
      MediaActionName,
      (details: MediaActionDetails) => void
    > = {
      play: () => actions.play(),
      pause: () => actions.pause(),
      previoustrack: () => actions.previous(),
      nexttrack: () => actions.next(),
      seekbackward: ({ seekOffset }) => actions.seekBy(-Math.abs(seekOffset ?? 5)),
      seekforward: ({ seekOffset }) => actions.seekBy(Math.abs(seekOffset ?? 5)),
      seekto: ({ seekTime }) => {
        if (typeof seekTime === "number" && Number.isFinite(seekTime)) {
          actions.seekTo(seekTime);
        }
      },
    };

    for (const action of actionNames) {
      port.setActionHandler(action, handlers[action]);
    }
  }

  forceRefresh(): void {
    this.lastTrackId = null;
    this.lastPlaybackState = null;
  }

  update(track: PublicTrack | null, isPlaying: boolean): void {
    if (!this.port) {
      return;
    }
    if (track && track.id !== this.lastTrackId) {
      const artwork = track.coverUrl
        ? [{ src: track.coverUrl, sizes: "512x512" }]
        : [];
      this.port.updateMetadata({
        title: track.title,
        artist: track.artist.name,
        album: track.album?.title ?? "",
        artwork,
      });
      this.lastTrackId = track.id;
    }
    const playbackState = track ? (isPlaying ? "playing" : "paused") : "none";
    if (playbackState !== this.lastPlaybackState) {
      this.port.setPlaybackState(playbackState);
      this.lastPlaybackState = playbackState;
    }
  }
}

function createBrowserPort(): MediaSessionPort | null {
  if (
    typeof navigator === "undefined"
    || !("mediaSession" in navigator)
  ) {
    return null;
  }

  const session = navigator.mediaSession;
  return {
    updateMetadata(metadata) {
      if (typeof MediaMetadata !== "undefined") {
        session.metadata = new MediaMetadata(metadata);
      }
    },
    setPlaybackState(state) {
      session.playbackState = state;
    },
    setActionHandler(action, handler) {
      try {
        session.setActionHandler(action, handler);
      } catch (error: unknown) {
        if (!(error instanceof TypeError)) {
          throw error;
        }
      }
    },
  };
}

export function createMediaSessionController(
  actions: MediaSessionActions,
  port: MediaSessionPort | null = createBrowserPort(),
): MediaSessionController {
  return new MediaSessionController(port, actions);
}
