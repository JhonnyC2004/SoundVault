import { useSyncExternalStore } from "react";

import type {
  DownloadProgress,
  OfflinePlaylistInput,
  PlaylistDownloadProgress,
  StorageSummary,
} from "../services/offline-storage";
import {
  getOfflineStorage,
  OfflineStorageError,
  type OfflineStorage,
} from "../services/offline-storage";
import type {
  DownloadQueueRecord,
  OfflinePlaylistRecord,
  OfflineTrackRecord,
} from "../schemas/offline";
import type { PublicTrack } from "../schemas/track";
import { getCatalogService } from "../services/catalog-service";

export interface OfflineStoreState {
  initialized: boolean;
  isOnline: boolean;
  isCheckingConnection: boolean;
  error: string | null;
  tracks: OfflineTrackRecord[];
  playlists: OfflinePlaylistRecord[];
  queue: DownloadQueueRecord[];
  progress: Readonly<Record<string, DownloadProgress>>;
  playlistProgress: Readonly<Record<string, PlaylistDownloadProgress>>;
  storage: StorageSummary;
}

const initialState: OfflineStoreState = {
  initialized: false,
  isOnline: typeof navigator === "undefined" || navigator.onLine !== false,
  isCheckingConnection: false,
  error: null,
  tracks: [],
  playlists: [],
  queue: [],
  progress: {},
  playlistProgress: {},
  storage: {
    storedBytes: 0,
    quotaBytes: null,
    browserUsageBytes: null,
    availableBytes: null,
  },
};

export class OfflineStore {
  private readonly listeners = new Set<() => void>();
  private state: OfflineStoreState;
  private initialization: Promise<void> | null = null;
  private readonly lastProgressUpdate = new Map<string, number>();
  private readonly onOnline = (): void => {
    void this.recheckConnection();
  };
  private readonly onOffline = (): void => {
    this.update({ isOnline: false, isCheckingConnection: false });
  };

  constructor(
    private readonly storage: OfflineStorage = getOfflineStorage(),
    private readonly connectionVerifier: () => Promise<void> = () => (
      getCatalogService().verifyConnection()
    ),
  ) {
    this.state = { ...initialState };
  }

  getSnapshot = (): OfflineStoreState => this.state;

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  initialize(): Promise<void> {
    if (!this.initialization) {
      this.initialization = this.start();
    }
    return this.initialization;
  }

  async refresh(): Promise<void> {
    try {
      const [tracks, playlists, queue, storage] = await Promise.all([
        this.storage.listTracks(),
        this.storage.listPlaylists(),
        this.storage.listQueue(),
        this.storage.getStorageSummary(),
      ]);
      this.update({ tracks, playlists, queue, storage });
    } catch (error: unknown) {
      this.update({ error: this.messageFor(error) });
      throw error;
    }
  }

  async downloadTrack(track: PublicTrack): Promise<void> {
    this.update({
      error: null,
      progress: {
        ...this.state.progress,
        [track.id]: {
          trackId: track.id,
          state: "pending",
          bytesReceived: 0,
          expectedBytes: track.sizeBytes,
        },
      },
    });
    try {
      await this.storage.downloadTrack(track, {
        onProgress: (progress) => this.reportTrackProgress(progress),
      });
      await this.refresh();
    } catch (error: unknown) {
      this.update({
        error: this.messageFor(error),
        progress: {
          ...this.state.progress,
          [track.id]: {
            trackId: track.id,
            state: "error",
            bytesReceived: this.state.progress[track.id]?.bytesReceived ?? 0,
            expectedBytes: track.sizeBytes,
            errorCode: error instanceof OfflineStorageError ? error.code : "DOWNLOAD_FAILED",
          },
        },
      });
      throw error;
    }
  }

  async downloadPlaylist(
    playlist: OfflinePlaylistInput,
    tracks: PublicTrack[],
  ): Promise<void> {
    this.update({
      error: null,
      playlistProgress: {
        ...this.state.playlistProgress,
        [playlist.id]: {
          completed: 0,
          total: tracks.length,
          failedTrackIds: [],
        },
      },
    });
    try {
      await this.storage.downloadPlaylist(playlist, tracks, (progress) => {
        this.update({
          playlistProgress: {
            ...this.state.playlistProgress,
            [playlist.id]: progress,
          },
        });
      }, (progress) => this.reportTrackProgress(progress));
      await this.refresh();
    } catch (error: unknown) {
      this.update({ error: this.messageFor(error) });
      await this.refresh();
      throw error;
    }
  }

  cancelTrack(trackId: string): void {
    this.storage.cancelDownload(trackId);
  }

  async deleteTrack(trackId: string): Promise<void> {
    await this.storage.deleteTrack(trackId);
    await this.refresh();
  }

  async deletePlaylist(playlistId: string): Promise<void> {
    await this.storage.removeOfflinePlaylist(playlistId);
    await this.refresh();
  }

  async requestPersistentStorage(): Promise<boolean | null> {
    return this.storage.requestPersistentStorage();
  }

  clearError(): void {
    this.update({ error: null });
  }

  private async start(): Promise<void> {
    if (typeof window !== "undefined") {
      window.addEventListener("online", this.onOnline);
      window.addEventListener("offline", this.onOffline);
    }
    try {
      const result = await this.storage.reconcile();
      if (result.invalidated > 0) {
        this.update({
          error: `${result.invalidated} descarga(s) incompleta(s) o dañada(s) requieren atención.`,
        });
      }
      await this.refresh();
      this.update({ initialized: true });
    } catch (error: unknown) {
      this.update({
        initialized: true,
        error: this.messageFor(error),
      });
    }
    if (this.state.isOnline) {
      void this.recheckConnection();
    }
  }

  async recheckConnection(): Promise<void> {
    if (typeof navigator !== "undefined" && !navigator.onLine) {
      this.update({ isOnline: false, isCheckingConnection: false });
      return;
    }
    this.update({ isCheckingConnection: true });
    try {
      await this.connectionVerifier();
      this.update({ isOnline: true, isCheckingConnection: false });
    } catch {
      this.update({ isOnline: false, isCheckingConnection: false });
    }
  }

  private reportTrackProgress(progress: DownloadProgress): void {
    const now = Date.now();
    const lastUpdate = this.lastProgressUpdate.get(progress.trackId) ?? 0;
    const current = this.state.progress[progress.trackId];
    if (
      progress.state === "downloading"
      && current?.state === "downloading"
      && now - lastUpdate < 250
      && progress.bytesReceived < progress.expectedBytes
    ) {
      return;
    }
    this.lastProgressUpdate.set(progress.trackId, now);
    this.update({
      progress: { ...this.state.progress, [progress.trackId]: progress },
    });
    if (progress.state !== "downloading" || progress.bytesReceived === 0) {
      void this.refresh().catch((error: unknown) => {
        console.error("Offline download progress refresh failed.", error);
      });
    }
  }

  private messageFor(error: unknown): string {
    if (error instanceof OfflineStorageError) {
      if (error.code === "QUOTA_EXCEEDED") {
        return "No hay espacio estimado suficiente. Elimina descargas y vuelve a intentar.";
      }
      if (error.code === "NETWORK_UNAVAILABLE") {
        return "Conéctate a internet para descargar pistas.";
      }
      if (error.code === "TRACK_NOT_AUTHORIZED") {
        return "No tienes permiso para descargar esta pista.";
      }
      if (error.code === "PLAYLIST_PARTIAL_FAILURE") {
        return "Algunas pistas no se descargaron. Revisa los errores y vuelve a intentar.";
      }
      if (error.code === "SIZE_UNSAFE") {
        return "No se pudo estimar el tamaño de esta descarga con seguridad.";
      }
      return "No se pudo completar el almacenamiento offline.";
    }
    return "No se pudo acceder al almacenamiento offline.";
  }

  private update(patch: Partial<OfflineStoreState>): void {
    this.state = { ...this.state, ...patch };
    for (const listener of this.listeners) {
      listener();
    }
  }
}

let singleton: OfflineStore | undefined;

export function getOfflineStore(): OfflineStore {
  singleton ??= new OfflineStore();
  return singleton;
}

export function useOfflineStore(): OfflineStoreState {
  return useSyncExternalStore(
    getOfflineStore().subscribe,
    getOfflineStore().getSnapshot,
    getOfflineStore().getSnapshot,
  );
}
