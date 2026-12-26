import { getEqualizerService } from "./equalizer";

export interface AudioEngineState {
  currentTime: number;
  duration: number;
  isPlaying: boolean;
  isLoading: boolean;
  ended: boolean;
  error: string | null;
  volume: number;
}

export interface AudioElementLike extends EventTarget {
  currentTime: number;
  duration: number;
  paused: boolean;
  volume: number;
  src: string;
  crossOrigin: string | null;
  play(): Promise<void>;
  pause(): void;
  load(): void;
}

type AudioFactory = () => AudioElementLike;
type AudioStateListener = (state: AudioEngineState) => void;

const initialState: AudioEngineState = {
  currentTime: 0,
  duration: 0,
  isPlaying: false,
  isLoading: false,
  ended: false,
  error: null,
  volume: 1,
};

function createBrowserAudio(): AudioElementLike {
  if (typeof Audio === "undefined") {
    throw new Error("Audio playback is only available in a browser.");
  }
  return new Audio();
}

export class AudioEngine {
  private readonly audio: AudioElementLike;
  private readonly listeners = new Set<AudioStateListener>();
  private state: AudioEngineState = { ...initialState };
  private pendingSeek = 0;
  private fadeMultiplier = 1;

  constructor(audioFactory: AudioFactory = createBrowserAudio) {
    this.audio = audioFactory();
    this.audio.addEventListener("loadedmetadata", this.onLoadedMetadata);
    this.audio.addEventListener("timeupdate", this.onTimeUpdate);
    this.audio.addEventListener("playing", this.onPlaying);
    this.audio.addEventListener("waiting", this.onWaiting);
    this.audio.addEventListener("pause", this.onPause);
    this.audio.addEventListener("ended", this.onEnded);
    this.audio.addEventListener("error", this.onError);
  }

  getSnapshot = (): AudioEngineState => this.state;

  subscribe = (listener: AudioStateListener): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  load(sourceUrl: string, startAtSeconds = 0): void {
    if (!Number.isFinite(startAtSeconds) || startAtSeconds < 0) {
      throw new RangeError("Initial playback position must be a non-negative finite number.");
    }
    this.pendingSeek = startAtSeconds;
    this.update({
      currentTime: startAtSeconds,
      duration: 0,
      isPlaying: false,
      isLoading: true,
      ended: false,
      error: null,
    });
    this.audio.crossOrigin = "use-credentials";
    this.audio.src = sourceUrl;
    this.audio.load();
  }

  play(): Promise<void> {
    this.update({ error: null, ended: false });
    const mediaElement = this.getMediaElement();
    if (mediaElement) {
      const equalizer = getEqualizerService();
      equalizer.attachMediaElement(mediaElement);
      equalizer.resumeIfNeeded();
    }
    return this.audio.play();
  }

  getMediaElement(): HTMLMediaElement | null {
    if (typeof HTMLMediaElement !== "undefined" && this.audio instanceof HTMLMediaElement) {
      return this.audio;
    }
    return null;
  }

  pause(): void {
    this.audio.pause();
  }

  seek(seconds: number): void {
    if (!Number.isFinite(seconds) || seconds < 0) {
      throw new RangeError("Seek position must be a non-negative finite number.");
    }
    const upperBound = Number.isFinite(this.audio.duration)
      ? this.audio.duration
      : seconds;
    this.audio.currentTime = Math.min(seconds, upperBound);
    this.update({ currentTime: this.audio.currentTime });
  }

  setVolume(volume: number): void {
    if (!Number.isFinite(volume) || volume < 0 || volume > 1) {
      throw new RangeError("Volume must be between 0 and 1.");
    }
    this.audio.volume = volume * this.fadeMultiplier;
    this.update({ volume });
  }

  setFadeMultiplier(multiplier: number): void {
    const safe = Number.isFinite(multiplier) ? Math.max(0, Math.min(1, multiplier)) : 1;
    this.fadeMultiplier = safe;
    this.audio.volume = this.state.volume * safe;
  }

  private readonly onLoadedMetadata = (): void => {
    const duration = Number.isFinite(this.audio.duration) ? this.audio.duration : 0;
    const currentTime = Math.min(this.pendingSeek, duration);
    if (currentTime > 0) {
      this.audio.currentTime = currentTime;
    }
    this.pendingSeek = 0;
    this.update({
      currentTime,
      duration,
      isLoading: false,
    });
  };

  private readonly onTimeUpdate = (): void => {
    this.update({ currentTime: this.audio.currentTime });
  };

  private readonly onPlaying = (): void => {
    this.update({ isPlaying: true, isLoading: false, error: null });
  };

  private readonly onWaiting = (): void => {
    this.update({ isLoading: true });
  };

  private readonly onPause = (): void => {
    this.update({ isPlaying: false, isLoading: false, ended: false });
  };

  private readonly onEnded = (): void => {
    this.update({ isPlaying: false, isLoading: false, ended: true });
  };

  private readonly onError = (): void => {
    this.update({
      isPlaying: false,
      isLoading: false,
      error: "AUDIO_PLAYBACK_FAILED",
    });
  };

  private update(patch: Partial<AudioEngineState>): void {
    this.state = { ...this.state, ...patch };
    for (const listener of this.listeners) {
      listener(this.state);
    }
  }
}

let singleton: AudioEngine | undefined;

export function getAudioEngine(): AudioEngine {
  singleton ??= new AudioEngine();
  return singleton;
}
