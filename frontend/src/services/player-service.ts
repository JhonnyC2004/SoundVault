import type { AudioEngine, AudioEngineState } from "../audio/audio-engine";
import { getAudioEngine } from "../audio/audio-engine";
import { getPlaybackCoordinator } from "../audio/playback-coordinator";
import {
  PlayerStateRecordSchema,
  type PlayerStateRecord,
} from "../schemas/offline";
import { PublicTrackSchema, type PublicTrack } from "../schemas/track";
import { getCatalogService } from "./catalog-service";
import { ApiRequestError } from "./api-client";
import { getAuthService } from "./auth-service";
import {
  AudioSourceResolver,
  type ResolvedAudioSource,
} from "./audio-source-resolver";
import { getOfflineStorage, type OfflineStorage } from "./offline-storage";
import { getHistoryService } from "./history-service";
import {
  createMediaSessionController,
  type MediaSessionController,
  type MediaSessionPort,
  type RepeatMode,
} from "./media-session";
import { shuffleWithoutImmediateRepeat } from "./shuffle";
import {
  DEFAULT_STREAM_RETRY,
  computeRetryDelayMs,
  shouldRetryStream,
} from "../audio/stream-retry";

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
  sourceKind: ResolvedAudioSource["kind"] | null;
  isRestoring: boolean;
  storageError: string | null;
}

type PlayerListener = (state: PlayerState) => void;
type HistoryRecorder = (trackId: string) => Promise<void | boolean>;
type PlayerPersistence = Pick<
  OfflineStorage,
  "getPlayerState" | "savePlayerState" | "getTrackSnapshot"
>;
type TrackLoader = (trackId: string) => Promise<PublicTrack>;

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
  private currentSource: ResolvedAudioSource | null = null;
  private readyPromise: Promise<void> = Promise.resolve();
  private persistenceTimer: ReturnType<typeof setTimeout> | undefined;
  private persistenceChain: Promise<void> = Promise.resolve();
  private fallbackTask: { requestId: number; promise: Promise<boolean> } | null = null;
  private retryAttempt = 0;
  private retryTimer: ReturnType<typeof setTimeout> | undefined;
  private restoring = false;
  private readonly onPageHide = (): void => this.persistState();
  private state: PlayerState;

  constructor(
    private readonly engine: AudioEngine,
    private readonly resolver: AudioSourceResolver,
    private readonly historyRecorder: HistoryRecorder = (trackId) => (
      getHistoryService().record(trackId)
    ),
    private readonly random: () => number = Math.random,
    mediaSessionPort: MediaSessionPort | null = null,
    private readonly persistence: PlayerPersistence | null = null,
    private readonly trackLoader: TrackLoader = (trackId) => (
      getCatalogService().getTrack(trackId)
    ),
  ) {
    this.restoring = persistence !== null;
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
      sourceKind: null,
      isRestoring: this.restoring,
      storageError: null,
    };
    this.mediaSession = mediaSessionPort
      ? this.createMediaSession(mediaSessionPort)
      : createMediaSessionController(this.mediaActions());
    this.unsubscribeEngine = engine.subscribe((engineState) => {
      this.update(engineState);
      this.handleEnded(engineState);
      if (engineState.isPlaying) {
        this.clearStreamRetry();
      }
      if (engineState.error) {
        this.handleEngineError();
      }
    });
    if (typeof window !== "undefined" && persistence) {
      window.addEventListener("pagehide", this.onPageHide);
    }
    this.readyPromise = persistence ? this.restoreState() : Promise.resolve();
  }

  getSnapshot = (): PlayerState => this.state;

  subscribe = (listener: PlayerListener): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  initialize(): Promise<void> {
    return this.readyPromise;
  }

  async play(trackInput: PublicTrack): Promise<void> {
    if (this.persistence) {
      await this.readyPromise;
    }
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

  async setQueue(tracksInput: readonly PublicTrack[], startIndex = 0): Promise<void> {
    if (this.persistence) {
      await this.readyPromise;
    }
    const parsedTracks = tracksInput.map((item) => PublicTrackSchema.parse(item));
    if (parsedTracks.length === 0) {
      this.engine.pause();
      this.currentSource?.release?.();
      this.currentSource = null;
      this.queueOrder = [];
      this.update({
        queue: [],
        currentEntryId: null,
        track: null,
        sourceKind: null,
        currentTime: 0,
        duration: 0,
        isPlaying: false,
        isLoading: false,
        error: null,
      });
      return;
    }
    const safeIndex = Math.max(0, Math.min(startIndex, parsedTracks.length - 1));
    const entries: QueueEntry[] = parsedTracks.map((track) => ({
      entryId: crypto.randomUUID(),
      track,
    }));
    this.queueOrder = entries.map(({ entryId }) => entryId);
    this.update({ queue: entries });
    if (this.state.shuffle) {
      this.update({ currentEntryId: entries[safeIndex]!.entryId });
      this.setShuffleOrder();
    }
    await this.playEntry(entries[safeIndex]!.entryId);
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

  restoreQueueEntry(trackInput: PublicTrack, index: number, makeCurrent = false): QueueEntry {
    const track = PublicTrackSchema.parse(trackInput);
    const entry = { entryId: crypto.randomUUID(), track };
    const queue = [...this.state.queue];
    const targetIndex = Math.max(0, Math.min(index, queue.length));
    queue.splice(targetIndex, 0, entry);
    if (this.state.shuffle) {
      const order = [...this.queueOrder];
      order.splice(Math.max(0, Math.min(targetIndex, order.length)), 0, entry.entryId);
      this.queueOrder = order;
    } else {
      this.queueOrder = queue.map(({ entryId }) => entryId);
    }
    if (makeCurrent || !this.state.currentEntryId) {
      this.update({
        queue,
        currentEntryId: entry.entryId,
        track,
        currentTime: 0,
        duration: 0,
        isPlaying: false,
        isLoading: false,
        error: null,
      });
      return entry;
    }
    this.update({ queue });
    return entry;
  }

  restoreQueueSnapshot(tracksInput: readonly PublicTrack[], activeIndex: number): void {
    if (tracksInput.length === 0) {
      return;
    }
    const parsedTracks = tracksInput.map((item) => PublicTrackSchema.parse(item));
    const entries: QueueEntry[] = parsedTracks.map((track) => ({
      entryId: crypto.randomUUID(),
      track,
    }));
    const safeIndex = activeIndex >= 0 && activeIndex < entries.length ? activeIndex : 0;
    const activeEntry = entries[safeIndex] ?? null;
    this.queueOrder = entries.map(({ entryId }) => entryId);
    this.update({
      queue: entries,
      currentEntryId: activeEntry?.entryId ?? null,
      track: activeEntry?.track ?? null,
      currentTime: 0,
      duration: 0,
      isPlaying: false,
      isLoading: false,
      error: null,
    });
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

  clearQueue(): void {
    this.requestId += 1;
    this.clearStreamRetry();
    this.engine.pause();
    this.currentSource?.release?.();
    this.currentSource = null;
    this.queueOrder = [];
    this.handledEnded = false;
    this.historyRecordedTrackId = undefined;
    getPlaybackCoordinator().clearIfActive("catalog");
    this.update({
      queue: [],
      currentEntryId: null,
      track: null,
      sourceKind: null,
      currentTime: 0,
      duration: 0,
      isPlaying: false,
      isLoading: false,
      ended: false,
      error: null,
    });
  }

  async playEntry(entryId: string): Promise<void> {
    if (this.persistence) {
      await this.readyPromise;
    }
    const entry = this.state.queue.find((item) => item.entryId === entryId);
    if (!entry) {
      throw new Error("The requested queue entry does not exist.");
    }

    const requestId = ++this.requestId;
    this.clearStreamRetry();
    getPlaybackCoordinator().activate("catalog");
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
    try {
      if (!sameTrack || !this.currentSource) {
        this.engine.pause();
        this.currentSource?.release?.();
        this.currentSource = null;
        this.update({ sourceKind: null });
        const source = this.resolver.isCurrentlyOnline()
          ? this.resolver.resolveNetwork(entry.track)
          : await this.resolver.resolve(entry.track);
        if (requestId !== this.requestId) {
          source.release?.();
          return;
        }
        this.currentSource = source;
        this.update({ sourceKind: source.kind });
        this.engine.load(source.url);
      }
      await this.engine.play();
    } catch (error: unknown) {
      if (requestId !== this.requestId) {
        return;
      }
      const recovered = this.currentSource?.kind === "network"
        ? await this.tryOfflineFallback(requestId, entry.track)
        : false;
      if (recovered) {
        await this.recordPlaybackAfterStart(requestId, entry.track, shouldRecordHistory);
        return;
      }
      this.update({
        isLoading: false,
        isPlaying: false,
        error: this.resolver.isCurrentlyOnline()
          ? "AUDIO_PLAYBACK_FAILED"
          : "OFFLINE_TRACK_UNAVAILABLE",
      });
      throw error;
    }

    await this.recordPlaybackAfterStart(requestId, entry.track, shouldRecordHistory);
  }

  private async recordPlaybackAfterStart(
    requestId: number,
    track: PublicTrack,
    shouldRecordHistory: boolean,
  ): Promise<void> {
    if (requestId !== this.requestId || !shouldRecordHistory) {
      return;
    }
    try {
      const recorded = await this.historyRecorder(track.id);
      if (recorded === false) {
        return;
      }
      if (requestId === this.requestId) {
        this.historyRecordedTrackId = track.id;
        this.update({ historyRevision: this.state.historyRevision + 1 });
      }
    } catch (error: unknown) {
      if (error instanceof ApiRequestError && error.status === 401) {
        getAuthService().markUnauthenticated();
        return;
      }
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

  setFadeMultiplier(multiplier: number): void {
    this.engine.setFadeMultiplier(multiplier);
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
    if (this.persistenceTimer) {
      clearTimeout(this.persistenceTimer);
    }
    if (typeof window !== "undefined" && this.persistence) {
      window.removeEventListener("pagehide", this.onPageHide);
    }
    this.currentSource?.release?.();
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
    if (!this.restoring && this.persistence) {
      const persistentChange = [
        "queue",
        "currentEntryId",
        "volume",
        "shuffle",
        "repeatMode",
      ].some((key) => key in patch);
      this.schedulePersistence(persistentChange);
    }
  }

  private async restoreState(): Promise<void> {
    try {
      const saved = await this.persistence?.getPlayerState();
      if (!saved) {
        return;
      }
      const restoredEntryIds = new Set<string>();
      let missingTracks = 0;
      const uniqueEntries: PlayerStateRecord["queueEntries"] = [];
      for (const savedEntry of saved.queueEntries) {
        if (restoredEntryIds.has(savedEntry.entryId)) {
          missingTracks += 1;
          continue;
        }
        restoredEntryIds.add(savedEntry.entryId);
        uniqueEntries.push(savedEntry);
      }
      const restoredEntries: Array<QueueEntry | null> = Array(uniqueEntries.length).fill(null);
      let nextEntryIndex = 0;
      const restoreWorkers = Array.from(
        { length: Math.min(4, uniqueEntries.length) },
        async () => {
          while (nextEntryIndex < uniqueEntries.length) {
            const index = nextEntryIndex;
            nextEntryIndex += 1;
            const savedEntry = uniqueEntries[index];
            if (!savedEntry) {
              continue;
            }
            let track = await this.loadOfflineSnapshot(savedEntry.trackId);
            if (!track && this.resolver.isCurrentlyOnline()) {
              try {
                track = await this.trackLoader(savedEntry.trackId);
              } catch {
                track = null;
              }
            }
            if (!track) {
              missingTracks += 1;
              continue;
            }
            try {
              restoredEntries[index] = {
                entryId: savedEntry.entryId,
                track: PublicTrackSchema.parse(track),
              };
            } catch {
              missingTracks += 1;
            }
          }
        },
      );
      await Promise.all(restoreWorkers);
      const queue = restoredEntries.filter(
        (entry): entry is QueueEntry => entry !== null,
      );

      const currentEntryId = saved.currentEntryId
        && queue.some(({ entryId }) => entryId === saved.currentEntryId)
        ? saved.currentEntryId
        : null;
      const currentEntry = queue.find(({ entryId }) => entryId === currentEntryId);
      const restoredPosition = currentEntry
        ? Math.min(
          saved.positionMs / 1000,
          currentEntry.track.durationMs / 1000,
        )
        : 0;
      this.queueOrder = queue.map(({ entryId }) => entryId);
      this.engine.setVolume(saved.volume);
      this.lastNonzeroVolume = saved.volume > 0 ? saved.volume : 1;
      this.update({
        queue,
        currentEntryId,
        track: currentEntry?.track ?? null,
        currentTime: restoredPosition,
        shuffle: saved.shuffle,
        repeatMode: saved.repeatMode,
        storageError: missingTracks > 0 ? "RESTORE_TRACKS_UNAVAILABLE" : null,
      });

      if (currentEntry) {
        try {
          const source = await this.resolver.resolve(currentEntry.track);
          this.currentSource = source;
          this.update({ sourceKind: source.kind });
          this.engine.load(source.url, restoredPosition);
        } catch {
          this.update({
            storageError: this.resolver.isCurrentlyOnline()
              ? "RESTORE_SOURCE_FAILED"
              : "OFFLINE_TRACK_UNAVAILABLE",
          });
        }
      }
      if (missingTracks > 0 && !this.state.storageError) {
        this.update({ storageError: "RESTORE_TRACKS_UNAVAILABLE" });
      }
    } catch (error: unknown) {
      this.update({ storageError: "PLAYER_STATE_RESTORE_FAILED" });
      console.error("Player state restoration failed.", error);
    } finally {
      this.restoring = false;
      this.update({ isRestoring: false });
    }
  }

  private schedulePersistence(immediate: boolean): void {
    if (immediate) {
      if (this.persistenceTimer) {
        clearTimeout(this.persistenceTimer);
        this.persistenceTimer = undefined;
      }
      this.persistState();
      return;
    }
    if (!this.persistenceTimer) {
      this.persistenceTimer = setTimeout(() => {
        this.persistenceTimer = undefined;
        this.persistState();
      }, 1000);
    }
  }

  private persistState(): void {
    if (!this.persistence || this.restoring) {
      return;
    }
    const snapshot = PlayerStateRecordSchema.parse({
      id: "current",
      queueEntries: this.state.queue.map(({ entryId, track }) => ({
        entryId,
        trackId: track.id,
      })),
      ...(this.state.currentEntryId ? { currentEntryId: this.state.currentEntryId } : {}),
      positionMs: Math.max(0, Math.floor(this.state.currentTime * 1000)),
      volume: this.state.volume,
      shuffle: this.state.shuffle,
      repeatMode: this.state.repeatMode,
      updatedAt: new Date().toISOString(),
    });
    this.persistenceChain = this.persistenceChain.then(async () => {
      await this.persistence?.savePlayerState(snapshot);
    }).catch((error: unknown) => {
      this.state = { ...this.state, storageError: "PLAYER_STATE_SAVE_FAILED" };
      for (const listener of this.listeners) {
        listener(this.state);
      }
      console.error("Player state persistence failed.", error);
    });
  }

  private clearStreamRetry(): void {
    this.retryAttempt = 0;
    if (this.retryTimer) {
      clearTimeout(this.retryTimer);
      this.retryTimer = undefined;
    }
  }

  private scheduleStreamRetry(requestId: number, track: PublicTrack): void {
    if (
      !this.currentSource
      || this.currentSource.kind !== "network"
      || !shouldRetryStream(this.retryAttempt, this.resolver.isCurrentlyOnline(), DEFAULT_STREAM_RETRY)
    ) {
      return;
    }
    const resumeAt = Math.max(0, this.state.currentTime);
    const delayMs = computeRetryDelayMs(this.retryAttempt + 1, DEFAULT_STREAM_RETRY);
    const sourceUrl = this.currentSource.url;
    this.retryAttempt += 1;
    if (this.retryTimer) {
      clearTimeout(this.retryTimer);
    }
    this.retryTimer = setTimeout(() => {
      this.retryTimer = undefined;
      if (
        requestId !== this.requestId
        || this.state.track?.id !== track.id
        || !this.resolver.isCurrentlyOnline()
      ) {
        return;
      }
      this.update({ isLoading: true, error: null });
      this.engine.load(sourceUrl, resumeAt);
      void this.engine.play().catch((error: unknown) => {
        console.error("Stream retry playback failed.", error);
      });
    }, delayMs);
  }

  private handleEngineError(): void {
    const track = this.state.track;
    const requestId = this.requestId;
    if (!track || this.currentSource?.kind !== "network") {
      return;
    }
    void this.tryOfflineFallback(requestId, track).then((recovered) => {
      if (!recovered && requestId === this.requestId) {
        this.scheduleStreamRetry(requestId, track);
      }
    }).catch((error: unknown) => {
      console.error("Offline playback fallback failed.", error);
    });
  }

  private tryOfflineFallback(
    requestId: number,
    track: PublicTrack,
  ): Promise<boolean> {
    if (this.fallbackTask?.requestId === requestId) {
      return this.fallbackTask.promise;
    }
    const promise = this.loadOfflineFallback(requestId, track);
    this.fallbackTask = { requestId, promise };
    const clearTask = (): void => {
      if (this.fallbackTask?.requestId === requestId) {
        this.fallbackTask = null;
      }
    };
    void promise.then(clearTask, clearTask);
    return promise;
  }

  private async loadOfflineFallback(
    requestId: number,
    track: PublicTrack,
  ): Promise<boolean> {
    try {
      const source = await this.resolver.resolveOffline(track);
      if (requestId !== this.requestId || this.state.track?.id !== track.id) {
        source.release?.();
        return false;
      }
      const position = this.state.currentTime;
      this.currentSource?.release?.();
      this.currentSource = source;
      this.update({ sourceKind: "offline", error: null });
      this.engine.load(source.url, position);
      await this.engine.play();
      return true;
    } catch (error: unknown) {
      this.update({
        error: this.resolver.isCurrentlyOnline()
          ? "AUDIO_PLAYBACK_FAILED"
          : "OFFLINE_TRACK_UNAVAILABLE",
        isLoading: false,
        isPlaying: false,
      });
      if (error instanceof Error && error.name !== "OfflineStorageError") {
        throw error;
      }
      return false;
    }
  }

  refreshMediaSession(): void {
    this.mediaSession?.forceRefresh();
    this.mediaSession?.update(this.state.track, this.state.isPlaying);
  }

  applyCoordinatedVolume(volume: number, muted: boolean): void {
    const safe = Math.max(0, Math.min(1, volume));
    this.engine.setVolume(safe);
    this.update({ volume: safe, muted });
  }

  private async loadOfflineSnapshot(trackId: string): Promise<PublicTrack | null> {
    try {
      return await this.persistence?.getTrackSnapshot(trackId) ?? null;
    } catch {
      return null;
    }
  }
}

let singleton: PlayerService | undefined;

export function getPlayerService(): PlayerService {
  if (!singleton) {
    const instance = new PlayerService(
      getAudioEngine(),
      new AudioSourceResolver(import.meta.env.VITE_API_BASE_URL, getOfflineStorage()),
      undefined,
      Math.random,
      undefined,
      getOfflineStorage(),
    );
    singleton = instance;
    getPlaybackCoordinator().register("catalog", {
      pause: () => instance.pause(),
      togglePlayback: () => instance.togglePlayback(),
      seekBy: (seconds) => instance.seekBy(seconds),
      changeVolumeBy: (amount) => {
        instance.changeVolumeBy(amount);
        getPlaybackCoordinator().setMasterVolume(instance.getSnapshot().volume, "catalog");
      },
      toggleMute: () => {
        instance.toggleMute();
        getPlaybackCoordinator().setMasterVolume(instance.getSnapshot().volume, "catalog");
      },
      applyVolume: (volume, muted) => instance.applyCoordinatedVolume(volume, muted),
      cycleRepeatMode: () => instance.cycleRepeatMode(),
      nextTrack: () => instance.nextTrack(),
      previousTrack: () => instance.previousTrack(),
    });
  }
  return singleton;
}
