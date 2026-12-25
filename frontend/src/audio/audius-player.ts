import {
  computeFadeInGain,
  computeFadeOutGain,
  loadCrossfadeSettings,
} from "./crossfade";
import { getEqualizerService } from "../audio/equalizer";
import type { AudiusTrackItem } from "../schemas/audius";
import { getAudiusService } from "../services/audius-service";
import { playerStore } from "../stores/playerStore";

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
 * Drives SoundVault's main BottomPlayer and NowPlayingSheet directly
 * while reusing the 5-band Web Audio Equalizer.
 */
export class AudiusPlayerService {
  private audio: HTMLAudioElement | null = null;
  private readonly listeners = new Set<Listener>();
  private lastNonzeroVolume = 1;
  private unsubscribedCatalog = false;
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
    this.ensureCatalogSync();
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  playFromQueue(tracks: readonly AudiusTrackItem[], index: number): void {
    const target = tracks[index];
    if (!target) {
      return;
    }
    this.ensureCatalogSync();
    this.update({ queue: [...tracks], currentIndex: index });
    this.playTrack(target);
  }

  playTrack(track: AudiusTrackItem): void {
    this.ensureCatalogSync();
    playerStore.pause();
    const audio = this.ensureAudio();
    if (this.state.track?.id === track.id) {
      this.togglePlayback();
      return;
    }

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
    audio.volume = this.state.muted ? 0 : this.state.volume;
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
    if (!this.state.track) {
      return;
    }
    const audio = this.ensureAudio();
    if (this.state.isPlaying) {
      audio.pause();
    } else {
      playerStore.pause();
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

  setVolume(volume: number): void {
    const safe = Math.max(0, Math.min(1, volume));
    if (safe > 0) {
      this.lastNonzeroVolume = safe;
    }
    if (this.audio) {
      this.audio.volume = safe;
    }
    this.update({ volume: safe, muted: safe === 0 });
  }

  toggleMute(): void {
    this.setVolume(this.state.muted ? this.lastNonzeroVolume : 0);
  }

  stop(): void {
    if (this.audio) {
      this.audio.pause();
      this.audio.src = "";
    }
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

  private ensureCatalogSync(): void {
    if (this.unsubscribedCatalog) {
      return;
    }
    this.unsubscribedCatalog = true;
    playerStore.subscribe(() => {
      if (playerStore.getSnapshot().isPlaying && this.state.track !== null) {
        this.stop();
      }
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
      if (cf.enabled && !this.state.muted && total > cf.durationSeconds * 2) {
        const remaining = total - time;
        if (time < cf.durationSeconds) {
          audio.volume = this.state.volume * computeFadeInGain(time / cf.durationSeconds);
        } else if (remaining <= cf.durationSeconds && remaining >= 0) {
          audio.volume = this.state.volume * computeFadeOutGain(1 - (remaining / cf.durationSeconds));
        } else {
          audio.volume = this.state.volume;
        }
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
  host[GLOBAL_KEY] ??= new AudiusPlayerService();
  return host[GLOBAL_KEY];
}
