import { getEqualizerService } from "../audio/equalizer";
import type { AudiusTrackItem } from "../schemas/audius";
import { getAudiusService } from "../services/audius-service";
import { playerStore } from "../stores/playerStore";

export interface AudiusPlayerState {
  track: AudiusTrackItem | null;
  isPlaying: boolean;
  isLoading: boolean;
  currentTime: number;
  duration: number;
  error: string | null;
}

type Listener = (state: AudiusPlayerState) => void;

/**
 * Native client-side player singleton for open Audius tracks.
 * Reuses SoundVault's Web Audio 5-band Equalizer and keeps HTMLAudioElement
 * strictly outside React components.
 */
export class AudiusPlayerService {
  private audio: HTMLAudioElement | null = null;
  private readonly listeners = new Set<Listener>();
  private state: AudiusPlayerState = {
    track: null,
    isPlaying: false,
    isLoading: false,
    currentTime: 0,
    duration: 0,
    error: null,
  };

  getSnapshot = (): AudiusPlayerState => this.state;

  subscribe = (listener: Listener): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  playTrack(track: AudiusTrackItem): void {
    playerStore.pause();
    const audio = this.ensureAudio();
    if (this.state.track?.id === track.id) {
      if (this.state.isPlaying) {
        audio.pause();
      } else {
        const eq = getEqualizerService();
        eq.attachMediaElement(audio);
        eq.resumeIfNeeded();
        void audio.play().catch(() => {
          this.update({ error: "No se pudo reanudar la pista." });
        });
      }
      return;
    }

    this.update({
      track,
      isLoading: true,
      isPlaying: false,
      currentTime: 0,
      duration: track.durationSeconds,
      error: null,
    });
    audio.crossOrigin = "anonymous";
    audio.src = getAudiusService().streamUrl(track.id);
    audio.load();
    const eq = getEqualizerService();
    eq.attachMediaElement(audio);
    eq.resumeIfNeeded();
    void audio.play().catch(() => {
      this.update({ isLoading: false, error: "No se pudo reproducir el stream desde Audius." });
    });
  }

  seek(seconds: number): void {
    if (!this.audio || !Number.isFinite(seconds) || seconds < 0) {
      return;
    }
    this.audio.currentTime = seconds;
    this.update({ currentTime: seconds });
  }

  stop(): void {
    if (this.audio) {
      this.audio.pause();
      this.audio.src = "";
    }
    this.update({
      track: null,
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
      this.update({ currentTime: audio.currentTime });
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
      this.update({ isPlaying: false, isLoading: false });
    });
    audio.addEventListener("error", () => {
      this.update({
        isPlaying: false,
        isLoading: false,
        error: "Error al cargar el audio desde Audius.",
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

let singleton: AudiusPlayerService | undefined;

export function getAudiusPlayer(): AudiusPlayerService {
  singleton ??= new AudiusPlayerService();
  return singleton;
}
