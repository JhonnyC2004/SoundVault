import { z } from "zod";

import type { AudioEngine, AudioEngineState } from "../audio/audio-engine";
import { getAudioEngine } from "../audio/audio-engine";
import { PublicTrackSchema, type PublicTrack } from "../schemas/track";
import { ApiClient, getApiClient, ApiRequestError } from "./api-client";
import { AudioSourceResolver } from "./audio-source-resolver";
import {
  createMediaSessionController,
  type MediaSessionController,
  type MediaSessionPort,
  type RepeatMode,
} from "./media-session";
import { shuffleWithoutImmediateRepeat } from "./shuffle";

const HistoryResponseSchema = z.object({
  id: z.string().uuid(),
  playedAt: z.string().datetime(),
}).strict();

export interface QueueEntry {
  entryId: string;
  track: PublicTrack;
}

export interface PlayerState extends AudioEngineState {
  track: PublicTrack | null;
  historyError: string | null;
  historyRevision: number;
  queue: QueueEntry[];
  currentEntryId: string | null;
  shuffle: boolean;
  repeatMode: RepeatMode;
  muted: boolean;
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
  private readonly mediaSession: MediaSessionController;
  private requestId = 0;
  private historyRecordedTrackId: string | undefined;
  private lastPlayedTrackId: string | null = null;
  private lastNonzeroVolume = 1;
  private handledEnded = false;
  private queueOrder: string[] = [];
  private state: PlayerState;

  constructor(
    private readonly engine: AudioEngine,
    private readonly resolver: AudioSourceResolver,
    private readonly historyRecorder: HistoryRecorder = (trackId) => (
      recordPlayback(getApiClient(), trackId)
    ),
    private readonly random: () => number = Math.random,
    mediaSessionPort: MediaSessionPort | null = null,
  ) {
    this.state = {
      ...engine.getSnapshot(),
      track: null,
      historyError: null,
      historyRevision: 0,
      queue: [],
      currentEntryId: null,
      shuffle: false,
      repeatMode: "off",
      muted: false,
    };
    this.mediaSession = mediaSessionPort
      ? this.createMediaSession(mediaSessionPort)
      : createMediaSessionController(this.mediaActions());
    this.unsubscribeEngine = engine.subscribe((engineState) => {
      this.update(engineState);
      this.handleEnded(engineState);
    });
  }

  getSnapshot = (): PlayerState => this.state;

  subscribe = (listener: PlayerListener): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  async play(trackInput: PublicTrack): Promise<void> {
    const track = PublicTrackSchema.parse(trackInput);
    let entry = this.state.queue.find(({ track: queued }) => queued.id === track.id);
    if (!entry) {
      entry = { entryId: crypto.randomUUID(), track };
      this.queueOrder = [...this.queueOrder, entry.entryId];
      this.update({ queue: [...this.state.queue, entry] });
      if (this.state.shuffle) {
        this.setShuffleOrder();
      }
    }
    await this.playEntry(entry.entryId);
  }

  addToQueue(trackInput: PublicTrack): QueueEntry {
    const track = PublicTrackSchema.parse(trackInput);
    const entry = { entryId: crypto.randomUUID(), track };
    this.queueOrder = [...this.queueOrder, entry.entryId];
    this.update({ queue: [...this.state.queue, entry] });
    if (this.state.shuffle) {
      this.setShuffleOrder();
    }
    return entry;
  }

  removeFromQueue(entryId: string): Promise<void> {
    const removedIndex = this.state.queue.findIndex((entry) => entry.entryId === entryId);
    if (removedIndex < 0) {
      return Promise.resolve();
    }

    const wasCurrent = this.state.currentEntryId === entryId;
    const currentOrderIndex = this.queueOrder.indexOf(entryId);
    const nextEntryId = wasCurrent
      ? this.queueOrder.slice(currentOrderIndex + 1).find((id) => id !== entryId)
        ?? this.queueOrder.slice(0, currentOrderIndex).reverse()
          .find((id) => id !== entryId)
        ?? null
      : null;
    this.queueOrder = this.queueOrder.filter((id) => id !== entryId);
    const queue = this.state.queue.filter((entry) => entry.entryId !== entryId);
    this.update({
      queue,
      currentEntryId: wasCurrent ? nextEntryId : this.state.currentEntryId,
      track: wasCurrent
        ? queue.find((entry) => entry.entryId === nextEntryId)?.track ?? null
        : this.state.track,
      ...(wasCurrent && !nextEntryId
        ? { currentTime: 0, duration: 0, isPlaying: false, isLoading: false }
        : {}),
    });

    if (!wasCurrent) {
      return Promise.resolve();
    }
    if (!nextEntryId) {
      this.engine.pause();
      return Promise.resolve();
    }
    return this.playEntry(nextEntryId);
  }

  moveQueueEntry(entryId: string, destinationIndex: number): void {
    const sourceIndex = this.state.queue.findIndex((entry) => entry.entryId === entryId);
    if (
      sourceIndex < 0
      || !Number.isInteger(destinationIndex)
      || destinationIndex < 0
      || destinationIndex >= this.state.queue.length
    ) {
      return;
    }
    const queue = [...this.state.queue];
    const [entry] = queue.splice(sourceIndex, 1);
    queue.splice(destinationIndex, 0, entry);
    const order = [...this.queueOrder];
    const orderSource = order.indexOf(entryId);
    order.splice(orderSource, 1);
    order.splice(destinationIndex, 0, entryId);
    this.queueOrder = order;
    if (!this.state.shuffle) {
      this.queueOrder = queue.map(({ entryId: id }) => id);
    }
    this.update({ queue });
  }

  async playEntry(entryId: string): Promise<void> {
    const entry = this.state.queue.find((item) => item.entryId === entryId);
    if (!entry) {
      throw new Error("The requested queue entry does not exist.");
    }

    const requestId = ++this.requestId;
    const sameTrack = this.state.track?.id === entry.track.id;
    const shouldRecordHistory = !sameTrack
      || this.state.ended
      || this.historyRecordedTrackId !== entry.track.id;
    this.handledEnded = false;
    this.update({
      currentEntryId: entryId,
      track: entry.track,
      historyError: null,
      error: null,
      ended: false,
    });
    if (!sameTrack) {
      this.engine.load(this.resolver.resolve(entry.track));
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
      await this.historyRecorder(entry.track.id);
      if (requestId === this.requestId) {
        this.historyRecordedTrackId = entry.track.id;
        this.update({ historyRevision: this.state.historyRevision + 1 });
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

  togglePlayback(): void {
    if (this.state.isPlaying) {
      this.pause();
      return;
    }
    const currentEntryId = this.state.currentEntryId;
    if (currentEntryId) {
      this.runPlaybackAction(() => this.playEntry(currentEntryId));
    } else {
      const firstEntry = this.state.queue[0];
      if (firstEntry) {
        this.runPlaybackAction(() => this.playEntry(firstEntry.entryId));
      }
    }
  }

  seek(seconds: number): void {
    this.engine.seek(seconds);
  }

  seekBy(seconds: number): void {
    this.seek(Math.max(0, this.state.currentTime + seconds));
  }

  setVolume(volume: number): void {
    this.engine.setVolume(volume);
    if (volume > 0) {
      this.lastNonzeroVolume = volume;
    }
    this.update({ muted: volume === 0 });
  }

  changeVolumeBy(amount: number): void {
    this.setVolume(Math.max(0, Math.min(1, this.state.volume + amount)));
  }

  toggleMute(): void {
    this.setVolume(this.state.muted ? this.lastNonzeroVolume : 0);
  }

  setShuffle(shuffle: boolean): void {
    if (shuffle === this.state.shuffle) {
      return;
    }
    if (shuffle) {
      this.setShuffleOrder();
    } else {
      this.queueOrder = this.state.queue.map(({ entryId }) => entryId);
    }
    this.update({ shuffle });
  }

  setRepeatMode(repeatMode: RepeatMode): void {
    this.update({ repeatMode });
  }

  cycleRepeatMode(): void {
    const nextMode: Record<RepeatMode, RepeatMode> = {
      off: "all",
      all: "one",
      one: "off",
    };
    this.setRepeatMode(nextMode[this.state.repeatMode]);
  }

  nextTrack(): void {
    const currentIndex = this.queueOrder.indexOf(this.state.currentEntryId ?? "");
    const nextEntryId = currentIndex < 0
      ? this.queueOrder[0]
      : this.queueOrder[currentIndex + 1];
    if (nextEntryId) {
      this.runPlaybackAction(() => this.playEntry(nextEntryId));
      return;
    }
    if (this.state.repeatMode === "all" && this.state.queue.length > 0) {
      if (this.state.shuffle) {
        this.queueOrder = shuffleWithoutImmediateRepeat(
          this.state.queue.map(({ entryId, track }) => ({
            entryId,
            trackId: track.id,
          })),
          this.lastPlayedTrackId,
          this.random,
        ).map(({ entryId }) => entryId);
      } else {
        this.queueOrder = this.state.queue.map(({ entryId }) => entryId);
      }
      const firstEntry = this.queueOrder[0];
      if (firstEntry) {
        this.runPlaybackAction(() => this.playEntry(firstEntry));
      }
    }
  }

  previousTrack(): void {
    if (this.state.currentTime > 3) {
      this.seek(0);
      return;
    }
    const currentIndex = this.queueOrder.indexOf(this.state.currentEntryId ?? "");
    const previousEntryId = currentIndex > 0
      ? this.queueOrder[currentIndex - 1]
      : this.state.repeatMode === "all"
        ? this.queueOrder[this.queueOrder.length - 1]
        : undefined;
    if (previousEntryId) {
      this.runPlaybackAction(() => this.playEntry(previousEntryId));
    }
  }

  dispose(): void {
    this.unsubscribeEngine();
    this.listeners.clear();
  }

  private setShuffleOrder(): void {
    const currentId = this.state.currentEntryId;
    const currentIndex = currentId ? this.queueOrder.indexOf(currentId) : -1;
    const completed = currentIndex >= 0
      ? this.queueOrder.slice(0, currentIndex)
      : [];
    const pendingIds = currentIndex >= 0
      ? this.queueOrder.slice(currentIndex + 1)
      : [...this.queueOrder];
    const pending = pendingIds.flatMap((entryId) => {
      const entry = this.state.queue.find((item) => item.entryId === entryId);
      return entry ? [entry] : [];
    });
    const shuffled = shuffleWithoutImmediateRepeat(
      pending.map(({ entryId, track }) => ({ entryId, trackId: track.id })),
      currentId
        ? this.currentEntry()?.track.id ?? this.lastPlayedTrackId
        : this.lastPlayedTrackId,
      this.random,
    ).map(({ entryId }) => entryId);
    this.queueOrder = [
      ...completed,
      ...(currentId ? [currentId] : []),
      ...shuffled,
    ];
  }

  private currentEntry(): QueueEntry | undefined {
    return this.state.queue.find(({ entryId }) => entryId === this.state.currentEntryId);
  }

  private handleEnded(engineState: AudioEngineState): void {
    if (!engineState.ended || this.handledEnded) {
      return;
    }
    this.handledEnded = true;
    if (this.state.repeatMode === "one" && this.state.currentEntryId) {
      this.seek(0);
      const currentEntryId = this.state.currentEntryId;
      this.runPlaybackAction(() => this.playEntry(currentEntryId));
      return;
    }
    this.lastPlayedTrackId = this.state.track?.id ?? null;
    this.nextTrack();
  }

  private mediaActions() {
    return {
      play: () => this.togglePlayback(),
      pause: () => this.pause(),
      previous: () => this.previousTrack(),
      next: () => this.nextTrack(),
      seekBy: (seconds: number) => this.seekBy(seconds),
      seekTo: (seconds: number) => this.seek(seconds),
    };
  }

  private createMediaSession(port: MediaSessionPort): MediaSessionController {
    return createMediaSessionController(this.mediaActions(), port);
  }

  private runPlaybackAction(action: () => Promise<void>): void {
    void action().catch((error: unknown) => {
      this.update({
        error: "AUDIO_PLAYBACK_FAILED",
        isLoading: false,
        isPlaying: false,
      });
      console.error("Player action failed.", error);
    });
  }

  private update(patch: Partial<PlayerState> | AudioEngineState): void {
    this.state = { ...this.state, ...patch };
    this.mediaSession.update(this.state.track, this.state.isPlaying);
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
