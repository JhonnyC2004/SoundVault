import { getEqualizerService } from "./equalizer";
import { getPlaybackCoordinator } from "./playback-coordinator";

export interface LocalAudioTrack {
  id: string;
  fileName: string;
  title: string;
  artist: string;
  album?: string;
  coverUrl?: string;
  lyricsContent?: string;
  lyricsFormat?: "LRC" | "PLAIN";
  sizeBytes: number;
  mimeType: string;
  url: string;
}

export interface LocalPlayerState {
  tracks: LocalAudioTrack[];
  activeTrackId: string | null;
  track: LocalAudioTrack | null;
  isPlaying: boolean;
  currentTime: number;
  duration: number;
  volume: number;
  muted: boolean;
  error: string | null;
}

type Listener = (state: LocalPlayerState) => void;

export function parseLocalFileName(fileName: string): { artist: string; title: string } {
  const withoutExt = fileName.replace(/\.[^.]+$/, "").replace(/_/g, " ").trim();
  const separator = withoutExt.indexOf(" - ");
  if (separator > 0) {
    return {
      artist: withoutExt.slice(0, separator).trim(),
      title: withoutExt.slice(separator + 3).trim(),
    };
  }
  return { artist: "Archivo local", title: withoutExt || "Pista local" };
}

function revokeTrackUrls(track: LocalAudioTrack): void {
  URL.revokeObjectURL(track.url);
  if (track.coverUrl) {
    URL.revokeObjectURL(track.coverUrl);
  }
}

/**
 * Self-contained client-side player singleton for user-selected local files.
 * Persists playback and Object URLs across route navigation until explicitly cleared.
 */
export class LocalFilePlayerService {
  private audio: HTMLAudioElement | null = null;
  private readonly listeners = new Set<Listener>();
  private readonly pendingRevokes = new Map<string, ReturnType<typeof setTimeout>>();
  private lastNonzeroVolume = 1;
  private fadeMultiplier = 1;
  private state: LocalPlayerState = {
    tracks: [],
    activeTrackId: null,
    track: null,
    isPlaying: false,
    currentTime: 0,
    duration: 0,
    volume: 1,
    muted: false,
    error: null,
  };

  getSnapshot = (): LocalPlayerState => this.state;

  subscribe = (listener: Listener): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  addTracks(
    added: LocalAudioTrack[],
    sidecarLyrics: Map<string, { content: string; format: "LRC" | "PLAIN" }>,
    getBaseName: (fileName: string) => string,
  ): void {
    const updated = [...this.state.tracks];
    for (const [base, lyric] of sidecarLyrics.entries()) {
      for (let index = 0; index < updated.length; index += 1) {
        if (getBaseName(updated[index]!.fileName) === base) {
          updated[index] = {
            ...updated[index]!,
            lyricsContent: lyric.content,
            lyricsFormat: lyric.format,
          };
        }
      }
    }
    const seen = new Set(updated.map((item) => item.id));
    for (const item of added) {
      if (seen.has(item.id)) {
        revokeTrackUrls(item);
      } else {
        seen.add(item.id);
        updated.push(item);
      }
    }
    const activeTrack = updated.find((item) => item.id === this.state.activeTrackId) ?? null;
    this.update({ tracks: updated, track: activeTrack });
  }

  attachLyricToTrack(trackId: string, content: string, format: "LRC" | "PLAIN"): void {
    const tracks = this.state.tracks.map((item) => (
      item.id === trackId
        ? { ...item, lyricsContent: content, lyricsFormat: format }
        : item
    ));
    const activeTrack = tracks.find((item) => item.id === this.state.activeTrackId) ?? null;
    this.update({ tracks, track: activeTrack });
  }

  removeTrack(trackId: string, deferRevoke = false): void {
    const target = this.state.tracks.find((item) => item.id === trackId);
    if (!target) {
      return;
    }
    if (deferRevoke) {
      const existingTimer = this.pendingRevokes.get(trackId);
      if (existingTimer) {
        clearTimeout(existingTimer);
      }
      const timer = setTimeout(() => {
        this.pendingRevokes.delete(trackId);
        if (!this.state.tracks.some((item) => item.id === trackId)) {
          revokeTrackUrls(target);
        }
      }, 6500);
      this.pendingRevokes.set(trackId, timer);
    } else {
      revokeTrackUrls(target);
    }
    const tracks = this.state.tracks.filter((item) => item.id !== trackId);
    const wasActive = this.state.activeTrackId === trackId
      || this.state.track?.id === trackId;
    if (tracks.length === 0 || wasActive) {
      this.update({ tracks });
      this.stop();
      return;
    }
    this.update({ tracks });
  }

  restoreTrack(track: LocalAudioTrack, index?: number, makeActive = false): void {
    const pendingTimer = this.pendingRevokes.get(track.id);
    if (pendingTimer) {
      clearTimeout(pendingTimer);
      this.pendingRevokes.delete(track.id);
    }
    if (this.state.tracks.some((item) => item.id === track.id)) {
      return;
    }
    const tracks = [...this.state.tracks];
    const targetIndex = typeof index === "number"
      ? Math.max(0, Math.min(index, tracks.length))
      : tracks.length;
    tracks.splice(targetIndex, 0, track);
    if (makeActive || !this.state.activeTrackId) {
      if (this.audio) {
        this.audio.src = track.url;
        this.audio.load();
      }
      this.update({
        tracks,
        activeTrackId: track.id,
        track,
        isPlaying: false,
        currentTime: 0,
        duration: 0,
        error: null,
      });
      return;
    }
    this.update({ tracks });
  }

  restoreQueueSnapshot(tracks: readonly LocalAudioTrack[], activeTrackId: string | null): void {
    if (tracks.length === 0) {
      return;
    }
    for (const track of tracks) {
      const pendingTimer = this.pendingRevokes.get(track.id);
      if (pendingTimer) {
        clearTimeout(pendingTimer);
        this.pendingRevokes.delete(track.id);
      }
    }
    const restored = [...tracks];
    const active = restored.find((item) => item.id === activeTrackId) ?? restored[0] ?? null;
    if (this.audio && active) {
      this.audio.src = active.url;
      this.audio.load();
    }
    this.update({
      tracks: restored,
      activeTrackId: active?.id ?? null,
      track: active,
      isPlaying: false,
      currentTime: 0,
      duration: 0,
      error: null,
    });
  }

  moveTrack(fromIndex: number, toIndex: number): void {
    if (
      !Number.isInteger(fromIndex)
      || !Number.isInteger(toIndex)
      || fromIndex < 0
      || toIndex < 0
      || fromIndex >= this.state.tracks.length
      || toIndex >= this.state.tracks.length
      || fromIndex === toIndex
    ) {
      return;
    }
    const tracks = [...this.state.tracks];
    const [moved] = tracks.splice(fromIndex, 1);
    if (!moved) {
      return;
    }
    tracks.splice(toIndex, 0, moved);
    this.update({ tracks });
  }

  clearQueue(deferRevoke = false): void {
    this.clearAll(deferRevoke);
  }

  clearAll(deferRevoke = false): void {
    if (this.audio) {
      this.audio.pause();
      this.audio.src = "";
    }
    const removed = [...this.state.tracks];
    if (deferRevoke) {
      for (const track of removed) {
        const existingTimer = this.pendingRevokes.get(track.id);
        if (existingTimer) {
          clearTimeout(existingTimer);
        }
        const timer = setTimeout(() => {
          this.pendingRevokes.delete(track.id);
          if (!this.state.tracks.some((item) => item.id === track.id)) {
            revokeTrackUrls(track);
          }
        }, 6500);
        this.pendingRevokes.set(track.id, timer);
      }
    } else {
      removed.forEach(revokeTrackUrls);
    }
    getPlaybackCoordinator().clearIfActive("local");
    this.update({
      tracks: [],
      activeTrackId: null,
      track: null,
      isPlaying: false,
      currentTime: 0,
      duration: 0,
      error: null,
    });
  }

  playTrack(track: LocalAudioTrack): void {
    const audio = this.ensureAudio();
    if (this.state.activeTrackId === track.id) {
      this.togglePlayback();
      return;
    }
    getPlaybackCoordinator().activate("local");
    this.update({
      activeTrackId: track.id,
      track,
      currentTime: 0,
      duration: 0,
      error: null,
    });
    audio.volume = (this.state.muted ? 0 : this.state.volume) * this.fadeMultiplier;
    audio.src = track.url;
    audio.load();
    const eq = getEqualizerService();
    eq.attachMediaElement(audio);
    eq.resumeIfNeeded();
    void audio.play().catch(() => {
      this.update({ error: "El navegador no pudo decodificar este archivo de audio." });
    });
  }

  retryCurrentTrack(): void {
    const track = this.state.track;
    if (!track) {
      return;
    }
    getPlaybackCoordinator().activate("local");
    const audio = this.ensureAudio();
    this.update({ error: null });
    audio.volume = (this.state.muted ? 0 : this.state.volume) * this.fadeMultiplier;
    audio.src = track.url;
    audio.load();
    const eq = getEqualizerService();
    eq.attachMediaElement(audio);
    eq.resumeIfNeeded();
    void audio.play().catch(() => {
      this.update({ error: "El navegador no pudo decodificar este archivo de audio." });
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
      return;
    }
    if (!audio.currentSrc && !audio.getAttribute("src")) {
      audio.src = track.url;
      audio.load();
    }
    getPlaybackCoordinator().activate("local");
    audio.volume = (this.state.muted ? 0 : this.state.volume) * this.fadeMultiplier;
    const eq = getEqualizerService();
    eq.attachMediaElement(audio);
    eq.resumeIfNeeded();
    void audio.play().catch(() => {
      this.update({ error: "No se pudo reproducir el archivo local." });
    });
  }

  pause(): void {
    if (this.audio) {
      this.audio.pause();
    }
  }

  nextTrack(): void {
    this.stepTrack(1);
  }

  previousTrack(): void {
    if (this.state.currentTime > 3) {
      this.seek(0);
      return;
    }
    this.stepTrack(-1);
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
      getPlaybackCoordinator().setMasterVolume(safe, "local");
    }
  }

  setFadeMultiplier(multiplier: number): void {
    const safe = Number.isFinite(multiplier) ? Math.max(0, Math.min(1, multiplier)) : 1;
    this.fadeMultiplier = safe;
    if (this.audio) {
      this.audio.volume = (this.state.muted ? 0 : this.state.volume) * safe;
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
    getPlaybackCoordinator().clearIfActive("local");
    this.update({
      activeTrackId: null,
      track: null,
      isPlaying: false,
      currentTime: 0,
      duration: 0,
      error: null,
    });
  }

  private stepTrack(delta: number): void {
    if (this.state.tracks.length === 0) {
      return;
    }
    const currentIndex = this.state.tracks.findIndex((item) => item.id === this.state.activeTrackId);
    if (currentIndex < 0) {
      return;
    }
    const nextIndex = (currentIndex + delta + this.state.tracks.length) % this.state.tracks.length;
    const target = this.state.tracks[nextIndex];
    if (target) {
      this.playTrack(target);
    }
  }

  private ensureAudio(): HTMLAudioElement {
    if (this.audio) {
      return this.audio;
    }
    const audio = new Audio();
    audio.addEventListener("loadedmetadata", () => {
      this.update({ duration: Number.isFinite(audio.duration) ? audio.duration : 0 });
    });
    audio.addEventListener("timeupdate", () => {
      this.update({ currentTime: audio.currentTime });
    });
    audio.addEventListener("playing", () => {
      this.update({ isPlaying: true, error: null });
    });
    audio.addEventListener("pause", () => {
      this.update({ isPlaying: false });
    });
    audio.addEventListener("ended", () => {
      if (this.state.tracks.length > 1) {
        this.stepTrack(1);
      } else {
        this.update({ isPlaying: false });
      }
    });
    audio.addEventListener("error", () => {
      this.update({
        isPlaying: false,
        error: this.state.error ?? "Error al leer el archivo local.",
      });
    });
    this.audio = audio;
    return audio;
  }

  private update(patch: Partial<LocalPlayerState>): void {
    this.state = { ...this.state, ...patch };
    for (const listener of this.listeners) {
      listener(this.state);
    }
  }
}

const GLOBAL_KEY = "__soundvaultLocalPlayer";

export function getLocalFilePlayer(): LocalFilePlayerService {
  const host = globalThis as typeof globalThis & { [GLOBAL_KEY]?: LocalFilePlayerService };
  if (!host[GLOBAL_KEY]) {
    const instance = new LocalFilePlayerService();
    host[GLOBAL_KEY] = instance;
    getPlaybackCoordinator().register("local", {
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
