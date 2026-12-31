import {
  computeFadeInGain,
  computeFadeOutGain,
  loadCrossfadeSettings,
} from "./crossfade";
import { getEqualizerService } from "./equalizer";
import { getPlaybackCoordinator } from "./playback-coordinator";
import type { AudiusTrackItem } from "../schemas/audius";
import { getAudiusService } from "../services/audius-service";

export interface AudiusPlayerState {
  track: AudiusTrackItem | null;
  queue: AudiusTrackItem[];
  currentIndex: number;
  isPlaying: boolean;
  isLoading: boolean;
  currentTime: number;
  duration: number;
  volume: number;
  muted: boolean;
  error: string | null;
}

type Listener = (state: AudiusPlayerState) => void;

/**
 * Native client-side player singleton for open Audius tracks.
 * Drives SoundVault's main BottomPlayer, NowPlayingSheet, and QueuePanel directly
 * while reusing the 5-band Web Audio Equalizer.
 */
export class AudiusPlayerService {
  private audio: HTMLAudioElement | null = null;
  private readonly listeners = new Set<Listener>();
  private lastNonzeroVolume = 1;
  private fadeMultiplier = 1;
  private pendingRestoreSrc: string | null = null;
  private lastLoadStartedAt = 0;
  private state: AudiusPlayerState = {
    track: null,
    queue: [],
    currentIndex: -1,
    isPlaying: false,
    isLoading: false,
    currentTime: 0,
    duration: 0,
    volume: 1,
    muted: false,
    error: null,
  };

  getSnapshot = (): AudiusPlayerState => this.state;

  subscribe = (listener: Listener): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  playFromQueue(tracks: readonly AudiusTrackItem[], index: number): void {
    const target = tracks[index];
    if (!target) {
      return;
    }
    this.update({ queue: [...tracks], currentIndex: index });
    this.playTrack(target);
  }

  addToQueue(track: AudiusTrackItem): boolean {
    if (this.state.queue.some((item) => item.id === track.id)) {
      return false;
    }
    this.update({ queue: [...this.state.queue, track] });
    return true;
  }

  restoreQueueEntry(track: AudiusTrackItem, index: number, makeCurrent = false): void {
    if (this.state.queue.some((item) => item.id === track.id)) {
      return;
    }
    const queue = [...this.state.queue];
    const targetIndex = Math.max(0, Math.min(index, queue.length));
    queue.splice(targetIndex, 0, track);
    if (makeCurrent || this.state.currentIndex < 0) {
      if (this.audio) {
        this.pendingRestoreSrc = getAudiusService().streamUrl(track.id);
        this.lastLoadStartedAt = Date.now();
        this.audio.crossOrigin = "anonymous";
        this.audio.src = this.pendingRestoreSrc;
        this.audio.load();
      }
      this.update({
        queue,
        currentIndex: targetIndex,
        track,
        isPlaying: false,
        isLoading: false,
        currentTime: 0,
        duration: track.durationSeconds,
        error: null,
      });
      return;
    }
    const nextIndex = this.state.currentIndex >= targetIndex
      ? this.state.currentIndex + 1
      : this.state.currentIndex;
    this.update({ queue, currentIndex: nextIndex });
  }

  restoreQueueSnapshot(tracks: readonly AudiusTrackItem[], activeIndex: number): void {
    if (tracks.length === 0) {
      return;
    }
    const queue = [...tracks];
    const safeIndex = activeIndex >= 0 && activeIndex < queue.length ? activeIndex : 0;
    const activeTrack = queue[safeIndex] ?? null;
    if (this.audio && activeTrack) {
      this.pendingRestoreSrc = getAudiusService().streamUrl(activeTrack.id);
      this.lastLoadStartedAt = Date.now();
      this.audio.crossOrigin = "anonymous";
      this.audio.src = this.pendingRestoreSrc;
      this.audio.load();
    }
    this.update({
      queue,
      currentIndex: activeTrack ? safeIndex : -1,
      track: activeTrack,
      isPlaying: false,
      isLoading: false,
      currentTime: 0,
      duration: activeTrack?.durationSeconds ?? 0,
      error: null,
    });
  }

  removeFromQueue(trackId: string): void {
    const removedIndex = this.state.queue.findIndex((item) => item.id === trackId);
    if (removedIndex < 0) {
      return;
    }
    const wasCurrent = removedIndex === this.state.currentIndex
      || this.state.track?.id === trackId;
    const queue = this.state.queue.filter((item) => item.id !== trackId);
    if (queue.length === 0 || wasCurrent) {
      this.update({ queue });
      this.stop();
      return;
    }
    const nextIndex = this.state.currentIndex > removedIndex
      ? this.state.currentIndex - 1
      : this.state.currentIndex;
    this.update({ queue, currentIndex: nextIndex });
  }

  moveQueueEntry(fromIndex: number, toIndex: number): void {
    if (
      !Number.isInteger(fromIndex)
      || !Number.isInteger(toIndex)
      || fromIndex < 0
      || toIndex < 0
      || fromIndex >= this.state.queue.length
      || toIndex >= this.state.queue.length
      || fromIndex === toIndex
    ) {
      return;
    }
    const queue = [...this.state.queue];
    const [moved] = queue.splice(fromIndex, 1);
    if (!moved) {
      return;
    }
    queue.splice(toIndex, 0, moved);
    const currentId = this.state.track?.id
      ?? this.state.queue[this.state.currentIndex]?.id
      ?? null;
    const nextIndex = currentId
      ? queue.findIndex((item) => item.id === currentId)
      : this.state.currentIndex;
    this.update({ queue, currentIndex: nextIndex });
  }

  clearQueue(): void {
    this.update({ queue: [] });
    this.stop();
  }

  playTrack(track: AudiusTrackItem): void {
    if (this.state.track?.id === track.id) {
      this.togglePlayback();
      return;
    }
    getPlaybackCoordinator().activate("audius");
    const audio = this.ensureAudio();
    const indexInQueue = this.state.queue.findIndex((item) => item.id === track.id);
    this.update({
      track,
      queue: indexInQueue >= 0 ? this.state.queue : [track],
      currentIndex: indexInQueue >= 0 ? indexInQueue : 0,
      isLoading: true,
      isPlaying: false,
      currentTime: 0,
      duration: track.durationSeconds,
      error: null,
    });
    audio.crossOrigin = "anonymous";
    audio.volume = (this.state.muted ? 0 : this.state.volume) * this.fadeMultiplier;
    this.pendingRestoreSrc = null;
    this.lastLoadStartedAt = Date.now();
    audio.src = getAudiusService().streamUrl(track.id);
    audio.load();
    const eq = getEqualizerService();
    eq.attachMediaElement(audio);
    eq.resumeIfNeeded();
    void audio.play().catch(() => {
      this.update({ isLoading: false, error: "AUDIO_PLAYBACK_FAILED" });
    });
  }

  retryCurrentTrack(): void {
    const track = this.state.track;
    if (!track) {
      return;
    }
    getPlaybackCoordinator().activate("audius");
    const audio = this.ensureAudio();
    this.update({ isLoading: true, isPlaying: false, error: null });
    audio.crossOrigin = "anonymous";
    audio.volume = (this.state.muted ? 0 : this.state.volume) * this.fadeMultiplier;
    this.pendingRestoreSrc = null;
    this.lastLoadStartedAt = Date.now();
    audio.src = getAudiusService().streamUrl(track.id);
    audio.load();
    const eq = getEqualizerService();
    eq.attachMediaElement(audio);
    eq.resumeIfNeeded();
    void audio.play().catch(() => {
      this.update({ isLoading: false, error: "AUDIO_PLAYBACK_FAILED" });
    });
  }

  togglePlayback(): void {
    const track = this.state.track;
    if (!track) {
      return;
    }
    const audio = this.ensureAudio();
    if (this.state.isPlaying) {
      audio.pause();
    } else {
      if (!audio.currentSrc && !audio.getAttribute("src")) {
        audio.crossOrigin = "anonymous";
        audio.src = getAudiusService().streamUrl(track.id);
        audio.load();
      }
      getPlaybackCoordinator().activate("audius");
      const eq = getEqualizerService();
      eq.attachMediaElement(audio);
      eq.resumeIfNeeded();
      void audio.play().catch(() => {
        this.update({ error: "AUDIO_PLAYBACK_FAILED" });
      });
    }
  }

  pause(): void {
    if (this.audio) {
      this.audio.pause();
    }
  }

  nextTrack(): void {
    if (this.state.queue.length === 0) {
      return;
    }
    const nextIndex = (this.state.currentIndex + 1) % this.state.queue.length;
    const next = this.state.queue[nextIndex];
    if (next) {
      this.update({ currentIndex: nextIndex });
      this.playTrack(next);
    }
  }

  previousTrack(): void {
    if (this.state.queue.length === 0) {
      return;
    }
    if (this.state.currentTime > 4) {
      this.seek(0);
      return;
    }
    const prevIndex = (this.state.currentIndex - 1 + this.state.queue.length) % this.state.queue.length;
    const prev = this.state.queue[prevIndex];
    if (prev) {
      this.update({ currentIndex: prevIndex });
      this.playTrack(prev);
    }
  }

  seek(seconds: number): void {
    if (!this.audio || !Number.isFinite(seconds) || seconds < 0) {
      return;
    }
    const max = this.state.duration > 0 ? this.state.duration : seconds;
    const clamped = Math.min(seconds, max);
    this.audio.currentTime = clamped;
    this.update({ currentTime: clamped });
  }

  seekBy(seconds: number): void {
    this.seek(Math.max(0, this.state.currentTime + seconds));
  }

  applyCoordinatedVolume(volume: number, muted: boolean): void {
    const safe = Math.max(0, Math.min(1, volume));
    if (safe > 0) {
      this.lastNonzeroVolume = safe;
    }
    if (this.audio) {
      this.audio.volume = (muted ? 0 : safe) * this.fadeMultiplier;
    }
    this.update({ volume: safe, muted });
  }

  setVolume(volume: number, broadcast = true): void {
    const safe = Math.max(0, Math.min(1, volume));
    if (safe > 0) {
      this.lastNonzeroVolume = safe;
    }
    if (this.audio) {
      this.audio.volume = safe * this.fadeMultiplier;
    }
    this.update({ volume: safe, muted: safe === 0 });
    if (broadcast) {
      getPlaybackCoordinator().setMasterVolume(safe, "audius");
    }
  }

  setFadeMultiplier(multiplier: number): void {
    const safe = Number.isFinite(multiplier) ? Math.max(0, Math.min(1, multiplier)) : 1;
    this.fadeMultiplier = safe;
    if (this.audio) {
      this.audio.volume = (this.state.muted ? 0 : this.state.volume) * safe;
    }
  }

  refreshVolume(): void {
    if (this.audio) {
      this.audio.volume = (this.state.muted ? 0 : this.state.volume) * this.fadeMultiplier;
    }
  }

  changeVolumeBy(amount: number): void {
    this.setVolume(Math.max(0, Math.min(1, this.state.volume + amount)));
  }

  toggleMute(): void {
    this.setVolume(this.state.muted ? this.lastNonzeroVolume : 0);
  }

  stop(): void {
    if (this.audio) {
      this.audio.pause();
      this.audio.src = "";
    }
    getPlaybackCoordinator().clearIfActive("audius");
    this.update({
      track: null,
      currentIndex: -1,
      isPlaying: false,
      isLoading: false,
      currentTime: 0,
      duration: 0,
      error: null,
    });
  }

  private ensureAudio(): HTMLAudioElement {
    if (this.audio) {
      return this.audio;
    }
    const audio = new Audio();
    audio.addEventListener("loadedmetadata", () => {
      this.update({
        duration: Number.isFinite(audio.duration) && audio.duration > 0
          ? audio.duration
          : (this.state.track?.durationSeconds ?? 0),
        isLoading: false,
      });
    });
    audio.addEventListener("timeupdate", () => {
      const time = audio.currentTime;
      const total = Number.isFinite(audio.duration) && audio.duration > 0
        ? audio.duration
        : (this.state.track?.durationSeconds ?? 0);
      const cf = loadCrossfadeSettings();
      const baseVolume = this.state.volume * this.fadeMultiplier;
      if (cf.enabled && !this.state.muted && total > cf.durationSeconds * 2) {
        const remaining = total - time;
        if (time < cf.durationSeconds) {
          audio.volume = baseVolume * computeFadeInGain(time / cf.durationSeconds);
        } else if (remaining <= cf.durationSeconds && remaining >= 0) {
          audio.volume = baseVolume * computeFadeOutGain(1 - (remaining / cf.durationSeconds));
        } else {
          audio.volume = baseVolume;
        }
      } else {
        audio.volume = this.state.muted ? 0 : baseVolume;
      }
      this.update({ currentTime: time });
    });
    audio.addEventListener("playing", () => {
      this.update({ isPlaying: true, isLoading: false, error: null });
    });
    audio.addEventListener("waiting", () => {
      this.update({ isLoading: true });
    });
    audio.addEventListener("pause", () => {
      this.update({ isPlaying: false, isLoading: false });
    });
    audio.addEventListener("ended", () => {
      if (this.state.queue.length > 1) {
        this.nextTrack();
      } else {
        this.update({ isPlaying: false, isLoading: false });
      }
    });
    audio.addEventListener("error", () => {
      const currentAttr = audio.getAttribute("src") ?? "";
      // Ignore synthetic error events emitted when programmatically clearing/switching src or aborting a pending stream.
      if (!currentAttr || audio.error?.code === 1) {
        return;
      }
      if (this.pendingRestoreSrc && Date.now() - this.lastLoadStartedAt < 4000) {
        this.pendingRestoreSrc = null;
        return;
      }
      this.update({
        isPlaying: false,
        isLoading: false,
        error: "AUDIO_PLAYBACK_FAILED",
      });
    });
    this.audio = audio;
    return audio;
  }

  private update(patch: Partial<AudiusPlayerState>): void {
    this.state = { ...this.state, ...patch };
    for (const listener of this.listeners) {
      listener(this.state);
    }
  }
}

const GLOBAL_KEY = "__soundvaultAudiusPlayer";

export function getAudiusPlayer(): AudiusPlayerService {
  const host = globalThis as typeof globalThis & { [GLOBAL_KEY]?: AudiusPlayerService };
  if (!host[GLOBAL_KEY]) {
    const instance = new AudiusPlayerService();
    host[GLOBAL_KEY] = instance;
    getPlaybackCoordinator().register("audius", {
      pause: () => instance.pause(),
      togglePlayback: () => instance.togglePlayback(),
      seekBy: (seconds) => instance.seekBy(seconds),
      changeVolumeBy: (amount) => instance.changeVolumeBy(amount),
      toggleMute: () => instance.toggleMute(),
      applyVolume: (volume, muted) => instance.applyCoordinatedVolume(volume, muted),
      nextTrack: () => instance.nextTrack(),
      previousTrack: () => instance.previousTrack(),
    });
  }
  return host[GLOBAL_KEY];
}
