import { z } from "zod";

import type { AudioEngine, AudioEngineState } from "../audio/audio-engine";
import { getAudioEngine } from "../audio/audio-engine";
import { PublicTrackSchema, type PublicTrack } from "../schemas/track";
import { ApiClient, getApiClient, ApiRequestError } from "./api-client";
import { AudioSourceResolver } from "./audio-source-resolver";

const HistoryResponseSchema = z.object({
  id: z.string().uuid(),
  playedAt: z.string().datetime(),
}).strict();

export interface PlayerState extends AudioEngineState {
  track: PublicTrack | null;
  historyError: string | null;
}

type PlayerListener = (state: PlayerState) => void;
type HistoryRecorder = (trackId: string) => Promise<void>;

async function recordPlayback(api: ApiClient, trackId: string): Promise<void> {
  await api.postJson("/me/history", {
    id: crypto.randomUUID(),
    trackId,
    progressMs: 0,
  }, HistoryResponseSchema);
}

export class PlayerService {
  private readonly listeners = new Set<PlayerListener>();
  private readonly unsubscribeEngine: () => void;
  private requestId = 0;
  private historyRecordedTrackId: string | undefined;
  private state: PlayerState;

  constructor(
    private readonly engine: AudioEngine,
    private readonly resolver: AudioSourceResolver,
    private readonly historyRecorder: HistoryRecorder = (trackId) => (
      recordPlayback(getApiClient(), trackId)
    ),
  ) {
    this.state = {
      ...engine.getSnapshot(),
      track: null,
      historyError: null,
    };
    this.unsubscribeEngine = engine.subscribe((engineState) => {
      this.update(engineState);
    });
  }

  getSnapshot = (): PlayerState => this.state;

  subscribe = (listener: PlayerListener): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  async play(trackInput: PublicTrack): Promise<void> {
    const track = PublicTrackSchema.parse(trackInput);
    const requestId = ++this.requestId;
    const sameTrack = this.state.track?.id === track.id;
    const shouldRecordHistory = !sameTrack
      || this.state.ended
      || this.historyRecordedTrackId !== track.id;
    this.update({ track, historyError: null });
    if (!sameTrack) {
      this.engine.load(this.resolver.resolve(track));
    }

    try {
      await this.engine.play();
    } catch (error: unknown) {
      if (requestId === this.requestId) {
        this.update({
          isLoading: false,
          isPlaying: false,
          error: "AUDIO_PLAYBACK_FAILED",
        });
      }
      throw error;
    }

    if (requestId !== this.requestId || !shouldRecordHistory) {
      return;
    }
    try {
      await this.historyRecorder(track.id);
      if (requestId === this.requestId) {
        this.historyRecordedTrackId = track.id;
      }
    } catch (error: unknown) {
      if (requestId === this.requestId) {
        this.update({
          historyError: error instanceof ApiRequestError
            ? error.code
            : "HISTORY_RECORD_FAILED",
        });
      }
    }
  }

  pause(): void {
    this.engine.pause();
  }

  seek(seconds: number): void {
    this.engine.seek(seconds);
  }

  setVolume(volume: number): void {
    this.engine.setVolume(volume);
  }

  dispose(): void {
    this.unsubscribeEngine();
    this.listeners.clear();
  }

  private update(patch: Partial<PlayerState> | AudioEngineState): void {
    this.state = { ...this.state, ...patch };
    for (const listener of this.listeners) {
      listener(this.state);
    }
  }
}

let singleton: PlayerService | undefined;

export function getPlayerService(): PlayerService {
  singleton ??= new PlayerService(
    getAudioEngine(),
    new AudioSourceResolver(),
  );
  return singleton;
}
