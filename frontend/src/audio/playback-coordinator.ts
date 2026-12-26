export type ActivePlaybackSource = "catalog" | "audius" | "local";

export interface CoordinatedTransportAdapter {
  pause(): void;
  togglePlayback(): void;
  seekBy(seconds: number): void;
  changeVolumeBy(amount: number): void;
  toggleMute(): void;
  cycleRepeatMode?(): void;
  nextTrack(): void;
  previousTrack(): void;
}

type Listener = (activeSource: ActivePlaybackSource | null) => void;

class PlaybackCoordinator {
  private readonly adapters = new Map<ActivePlaybackSource, CoordinatedTransportAdapter>();
  private readonly listeners = new Set<Listener>();
  private activeSource: ActivePlaybackSource | null = null;

  register(source: ActivePlaybackSource, adapter: CoordinatedTransportAdapter): () => void {
    this.adapters.set(source, adapter);
    return () => {
      if (this.adapters.get(source) === adapter) {
        this.adapters.delete(source);
      }
    };
  }

  getActiveSource = (): ActivePlaybackSource | null => this.activeSource;

  subscribe = (listener: Listener): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  /**
   * Claims exclusive audio output for `source` and pauses all other registered engines.
   */
  activate(source: ActivePlaybackSource): void {
    for (const [kind, adapter] of this.adapters.entries()) {
      if (kind !== source) {
        adapter.pause();
      }
    }
    if (this.activeSource !== source) {
      this.activeSource = source;
      this.emit();
    }
  }

  clearIfActive(source: ActivePlaybackSource): void {
    if (this.activeSource === source) {
      this.activeSource = null;
      this.emit();
    }
  }

  private resolveAdapter(): CoordinatedTransportAdapter | undefined {
    if (this.activeSource && this.adapters.has(this.activeSource)) {
      return this.adapters.get(this.activeSource);
    }
    return this.adapters.get("catalog");
  }

  togglePlayback(): void {
    this.resolveAdapter()?.togglePlayback();
  }

  seekBy(seconds: number): void {
    this.resolveAdapter()?.seekBy(seconds);
  }

  changeVolumeBy(amount: number): void {
    this.resolveAdapter()?.changeVolumeBy(amount);
  }

  toggleMute(): void {
    this.resolveAdapter()?.toggleMute();
  }

  cycleRepeatMode(): void {
    const adapter = this.resolveAdapter();
    adapter?.cycleRepeatMode?.();
  }

  nextTrack(): void {
    this.resolveAdapter()?.nextTrack();
  }

  previousTrack(): void {
    this.resolveAdapter()?.previousTrack();
  }

  private emit(): void {
    for (const listener of this.listeners) {
      listener(this.activeSource);
    }
  }
}

const GLOBAL_KEY = "__soundvaultPlaybackCoordinator";

export function getPlaybackCoordinator(): PlaybackCoordinator {
  const host = globalThis as typeof globalThis & { [GLOBAL_KEY]?: PlaybackCoordinator };
  host[GLOBAL_KEY] ??= new PlaybackCoordinator();
  return host[GLOBAL_KEY];
}
