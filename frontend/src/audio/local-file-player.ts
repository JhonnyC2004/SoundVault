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
  activeTrackId: string | null;
  isPlaying: boolean;
  currentTime: number;
  duration: number;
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

/**
 * Self-contained client-side player for user-selected local files.
 * Keeps HTMLAudioElement encapsulated outside React components and never uploads audio.
 */
export class LocalFilePlayerService {
  private audio: HTMLAudioElement | null = null;
  private readonly listeners = new Set<Listener>();
  private state: LocalPlayerState = {
    activeTrackId: null,
    isPlaying: false,
    currentTime: 0,
    duration: 0,
    error: null,
  };

  getSnapshot = (): LocalPlayerState => this.state;

  subscribe = (listener: Listener): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  playTrack(track: LocalAudioTrack): void {
    const audio = this.ensureAudio();
    if (this.state.activeTrackId === track.id) {
      if (this.state.isPlaying) {
        audio.pause();
      } else {
        void audio.play().catch(() => {
          this.update({ error: "No se pudo reproducir el archivo local." });
        });
      }
      return;
    }
    this.update({
      activeTrackId: track.id,
      currentTime: 0,
      duration: 0,
      error: null,
    });
    audio.src = track.url;
    audio.load();
    void audio.play().catch(() => {
      this.update({ error: "El navegador no pudo decodificar este archivo de audio." });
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
    this.update({ activeTrackId: null, isPlaying: false, currentTime: 0, duration: 0, error: null });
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
      this.update({ isPlaying: false });
    });
    audio.addEventListener("error", () => {
      this.update({ isPlaying: false, error: "Error al leer el archivo local." });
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

let singleton: LocalFilePlayerService | undefined;

export function getLocalFilePlayer(): LocalFilePlayerService {
  singleton ??= new LocalFilePlayerService();
  return singleton;
}
