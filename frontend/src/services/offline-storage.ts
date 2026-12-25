import Dexie, { type Table } from "dexie";

import {
  DownloadQueueRecordSchema,
  OfflinePlaylistRecordSchema,
  OfflineTrackRecordSchema,
  PlayerStateRecordSchema,
  type DownloadQueueRecord,
  type OfflinePlaylistRecord,
  type OfflineTrackRecord,
  type PlayerStateRecord,
} from "../schemas/offline";
import { PublicTrackSchema, type PublicTrack } from "../schemas/track";

export const OFFLINE_AUDIO_CACHE = "soundvault-offline-audio-v1";
const DATABASE_NAME = "soundvault-offline-v1";

export interface OfflineDatabase extends Dexie {
  offlineTracks: Table<OfflineTrackRecord, string>;
  offlinePlaylists: Table<OfflinePlaylistRecord, string>;
  downloadQueue: Table<DownloadQueueRecord, string>;
  playerState: Table<PlayerStateRecord, string>;
}

export class SoundVaultDatabase extends Dexie implements OfflineDatabase {
  offlineTracks!: Table<OfflineTrackRecord, string>;
  offlinePlaylists!: Table<OfflinePlaylistRecord, string>;
  downloadQueue!: Table<DownloadQueueRecord, string>;
  playerState!: Table<PlayerStateRecord, string>;

  constructor(name = DATABASE_NAME) {
    super(name);
    this.version(1).stores({
      offline_tracks: "&trackId, downloadState, updatedAt",
      offline_playlists: "&playlistId, updatedAt, downloadState",
      download_queue: "&id, trackId, state, createdAt, updatedAt",
      player_state: "&id",
    });
    this.offlineTracks = this.table("offline_tracks");
    this.offlinePlaylists = this.table("offline_playlists");
    this.downloadQueue = this.table("download_queue");
    this.playerState = this.table("player_state");
  }
}

export interface AudioCachePort {
  match(request: string): Promise<Response | undefined>;
  put(request: string, response: Response): Promise<void>;
  delete(request: string): Promise<boolean>;
}

export interface CacheStoragePort {
  open(cacheName: string): Promise<AudioCachePort>;
}

export interface StorageEstimate {
  usage?: number;
  quota?: number;
}

export interface OfflineStorageOptions {
  database?: OfflineDatabase;
  cacheStorage?: CacheStoragePort;
  fetcher?: typeof fetch;
  estimateStorage?: () => Promise<StorageEstimate | null>;
  isOnline?: () => boolean;
  apiBaseUrl?: string;
  origin?: () => string;
  now?: () => Date;
}

export interface DownloadProgress {
  trackId: string;
  state: "pending" | "downloading" | "completed" | "error";
  bytesReceived: number;
  expectedBytes: number;
  errorCode?: string;
}

export interface OfflinePlaylistInput {
  id: string;
  name: string;
  visibility: "PRIVATE" | "PUBLIC";
  updatedAt: string;
}

export interface PlaylistDownloadProgress {
  completed: number;
  total: number;
  failedTrackIds: string[];
}

export interface StorageSummary {
  storedBytes: number;
  quotaBytes: number | null;
  browserUsageBytes: number | null;
  availableBytes: number | null;
}

export class OfflineStorageError extends Error {
  constructor(
    public readonly code: string,
    message: string,
    options?: ErrorOptions,
  ) {
    super(message, options);
    this.name = "OfflineStorageError";
  }
}

const browserCacheStorage: CacheStoragePort = {
  async open(cacheName) {
    if (typeof caches === "undefined") {
      throw new OfflineStorageError("CACHE_UNAVAILABLE", "Cache API is unavailable.");
    }
    return caches.open(cacheName);
  },
};

const browserEstimateStorage = async (): Promise<StorageEstimate | null> => {
  if (typeof navigator === "undefined" || !navigator.storage?.estimate) {
    return null;
  }
  const estimate = await navigator.storage.estimate();
  return {
    ...(typeof estimate.usage === "number" ? { usage: estimate.usage } : {}),
    ...(typeof estimate.quota === "number" ? { quota: estimate.quota } : {}),
  };
};

let databaseSingleton: SoundVaultDatabase | undefined;

export function getOfflineDatabase(): SoundVaultDatabase {
  databaseSingleton ??= new SoundVaultDatabase();
  return databaseSingleton;
}

export class OfflineStorage {
  private readonly database: OfflineDatabase;
  private readonly cacheStorage: CacheStoragePort;
  private readonly fetcher: typeof fetch;
  private readonly estimateStorage: () => Promise<StorageEstimate | null>;
  private readonly isOnline: () => boolean;
  private readonly apiBaseUrl: string;
  private readonly origin: () => string;
  private readonly now: () => Date;
  private readonly activeDownloads = new Map<string, Promise<OfflineTrackRecord>>();
  private readonly downloadControllers = new Map<string, AbortController>();

  constructor(options: OfflineStorageOptions = {}) {
    this.database = options.database ?? getOfflineDatabase();
    this.cacheStorage = options.cacheStorage ?? browserCacheStorage;
    this.fetcher = options.fetcher ?? globalThis.fetch.bind(globalThis);
    this.estimateStorage = options.estimateStorage ?? browserEstimateStorage;
    this.isOnline = options.isOnline ?? (() => (
      typeof navigator === "undefined" || navigator.onLine !== false
    ));
    this.apiBaseUrl = options.apiBaseUrl ?? import.meta.env.VITE_API_BASE_URL ?? "";
    this.origin = options.origin ?? (() => (
      typeof location === "undefined" ? "http://localhost" : location.origin
    ));
    this.now = options.now ?? (() => new Date());
  }

  async downloadTrack(
    trackInput: PublicTrack,
    options: {
      signal?: AbortSignal;
      playlistId?: string;
      onProgress?: (progress: DownloadProgress) => void;
    } = {},
  ): Promise<OfflineTrackRecord> {
    const track = PublicTrackSchema.parse(trackInput);
    const existing = this.activeDownloads.get(track.id);
    if (existing) {
      return existing;
    }
    const task = this.performDownload(track, options);
    this.activeDownloads.set(track.id, task);
    try {
      return await task;
    } finally {
      this.activeDownloads.delete(track.id);
      this.downloadControllers.delete(track.id);
    }
  }

  cancelDownload(trackId: string): void {
    this.downloadControllers.get(trackId)?.abort();
  }

  async downloadPlaylist(
    playlist: OfflinePlaylistInput,
    tracksInput: PublicTrack[],
    onProgress?: (progress: PlaylistDownloadProgress) => void,
    onTrackProgress?: (progress: DownloadProgress) => void,
  ): Promise<void> {
    const uniqueTracks = [...new Map(
      tracksInput.map((trackInput) => {
        const track = PublicTrackSchema.parse(trackInput);
        return [track.id, track] as const;
      }),
    ).values()];
    const now = this.now().toISOString();
    const completedRecords = await this.database.offlineTracks
      .where("downloadState")
      .equals("completed")
      .toArray();
    const completedById = new Map(completedRecords.map((record) => [
      record.trackId,
      OfflineTrackRecordSchema.safeParse(record),
    ]));
    const existingIds = new Set<string>();
    for (const track of uniqueTracks) {
      const storedResult = completedById.get(track.id);
      if (
        !storedResult?.success
        || storedResult.data.version !== track.version
        || storedResult.data.checksum !== track.checksum
        || storedResult.data.sizeBytes !== track.sizeBytes
        || storedResult.data.mimeType !== track.mimeType
      ) {
        continue;
      }
      try {
        if (await this.getVerifiedAudio(track.id)) {
          existingIds.add(track.id);
        }
      } catch {
        continue;
      }
    }
    const requiredBytes = uniqueTracks.reduce(
      (total, track) => total + (existingIds.has(track.id) ? 0 : track.sizeBytes),
      0,
    );
    await this.assertQuota(requiredBytes);
    await this.database.offlinePlaylists.put(OfflinePlaylistRecordSchema.parse({
      playlistId: playlist.id,
      name: playlist.name,
      trackIds: uniqueTracks.map(({ id }) => id),
      visibility: playlist.visibility,
      serverUpdatedAt: playlist.updatedAt,
      cachedAt: now,
      downloadState: "downloading",
      expectedTrackCount: uniqueTracks.length,
    }));

    let completed = 0;
    let nextIndex = 0;
    const failedTrackIds: string[] = [];
    const workers = Array.from(
      { length: Math.min(2, uniqueTracks.length) },
      async () => {
        while (nextIndex < uniqueTracks.length) {
          const index = nextIndex;
          nextIndex += 1;
          const track = uniqueTracks[index];
          if (!track) {
            continue;
          }
          try {
            await this.downloadTrack(track, {
              playlistId: playlist.id,
              onProgress: onTrackProgress,
            });
            completed += 1;
          } catch {
            failedTrackIds.push(track.id);
          }
          onProgress?.({
            completed,
            total: uniqueTracks.length,
            failedTrackIds: [...failedTrackIds],
          });
        }
      },
    );
    await Promise.all(workers);

    await this.database.offlinePlaylists.put(OfflinePlaylistRecordSchema.parse({
      playlistId: playlist.id,
      name: playlist.name,
      trackIds: uniqueTracks.map(({ id }) => id),
      visibility: playlist.visibility,
      serverUpdatedAt: playlist.updatedAt,
      cachedAt: this.now().toISOString(),
      downloadState: failedTrackIds.length === 0 ? "completed" : "error",
      expectedTrackCount: uniqueTracks.length,
      ...(failedTrackIds.length > 0 ? { errorCode: "PLAYLIST_PARTIAL_FAILURE" } : {}),
    }));

    if (failedTrackIds.length > 0) {
      throw new OfflineStorageError(
        "PLAYLIST_PARTIAL_FAILURE",
        `${failedTrackIds.length} playlist track(s) could not be downloaded.`,
      );
    }
  }

  async deleteTrack(trackId: string): Promise<void> {
    const record = await this.database.offlineTracks.get(trackId);
    const cache = await this.cacheStorage.open(OFFLINE_AUDIO_CACHE);
    await cache.delete(this.cacheKey(trackId));
    if (record?.audioCacheKey && record.audioCacheKey !== this.cacheKey(trackId)) {
      await cache.delete(record.audioCacheKey);
    }
    await this.database.transaction(
      "rw",
      this.database.offlineTracks,
      this.database.downloadQueue,
      this.database.offlinePlaylists,
      async () => {
        await this.database.offlineTracks.delete(trackId);
        await this.database.downloadQueue.where("trackId").equals(trackId).delete();
        const playlists = await this.database.offlinePlaylists.toArray();
        await Promise.all(playlists
          .filter(({ trackIds }) => trackIds.includes(trackId))
          .map((playlist) => this.database.offlinePlaylists.put({
            ...playlist,
            downloadState: "error",
            errorCode: "TRACK_REMOVED",
            cachedAt: this.now().toISOString(),
          })));
      },
    );
  }

  async removeOfflinePlaylist(playlistId: string): Promise<void> {
    await this.database.offlinePlaylists.delete(playlistId);
  }

  async getVerifiedAudio(trackId: string): Promise<Blob | null> {
    const stored = await this.database.offlineTracks.get(trackId);
    if (!stored || stored.downloadState !== "completed") {
      return null;
    }
    const record = OfflineTrackRecordSchema.parse(stored);
    if (record.trackId !== trackId || record.track.id !== trackId) {
      await this.markTrackError(record, "CACHE_METADATA_MISMATCH");
      throw new OfflineStorageError(
        "CACHE_METADATA_MISMATCH",
        "The offline track metadata does not match its stored key.",
      );
    }
    const cache = await this.cacheStorage.open(OFFLINE_AUDIO_CACHE);
    const response = await cache.match(record.audioCacheKey);
    if (!response) {
      await this.markTrackError(record, "CACHE_MISSING");
      throw new OfflineStorageError(
        "CACHE_MISSING",
        "The verified offline audio resource is missing.",
      );
    }

    const blob = await response.blob();
    if (!(await this.blobMatches(record, blob, response.headers))) {
      await cache.delete(record.audioCacheKey);
      await this.markTrackError(record, "CHECKSUM_MISMATCH");
      throw new OfflineStorageError(
        "CHECKSUM_MISMATCH",
        "The offline audio failed integrity verification.",
      );
    }
    return blob;
  }

  async getTrackSnapshot(trackId: string): Promise<PublicTrack | null> {
    const record = await this.database.offlineTracks.get(trackId);
    if (!record || record.downloadState !== "completed") {
      return null;
    }
    return PublicTrackSchema.parse(record.track);
  }

  async getCompletedTracks(): Promise<OfflineTrackRecord[]> {
    const stored = await this.database.offlineTracks
      .where("downloadState")
      .equals("completed")
      .toArray();
    return stored.map((record) => OfflineTrackRecordSchema.parse(record));
  }

  async listTracks(): Promise<OfflineTrackRecord[]> {
    const stored = await this.database.offlineTracks.toArray();
    return stored.map((record) => OfflineTrackRecordSchema.parse(record));
  }

  async listPlaylists(): Promise<OfflinePlaylistRecord[]> {
    const stored = await this.database.offlinePlaylists.toArray();
    return stored.map((record) => OfflinePlaylistRecordSchema.parse(record));
  }

  async listQueue(): Promise<DownloadQueueRecord[]> {
    const stored = await this.database.downloadQueue.toArray();
    return stored.map((record) => DownloadQueueRecordSchema.parse(record));
  }

  async getPlayerState(): Promise<PlayerStateRecord | null> {
    const stored = await this.database.playerState.get("current");
    if (!stored) {
      return null;
    }
    const parsed = PlayerStateRecordSchema.safeParse(stored);
    if (!parsed.success) {
      await this.database.playerState.delete("current");
      throw new OfflineStorageError(
        "PLAYER_STATE_CORRUPT",
        "The persisted player state could not be validated.",
      );
    }
    return parsed.data;
  }

  async savePlayerState(state: PlayerStateRecord): Promise<void> {
    await this.database.playerState.put(PlayerStateRecordSchema.parse(state));
  }

  async getStorageSummary(): Promise<StorageSummary> {
    const completed = await this.getCompletedTracks();
    const estimate = await this.estimateStorage();
    const quotaBytes = estimate?.quota ?? null;
    const browserUsageBytes = estimate?.usage ?? null;
    return {
      storedBytes: completed.reduce((total, track) => total + track.sizeBytes, 0),
      quotaBytes,
      browserUsageBytes,
      availableBytes: quotaBytes === null || browserUsageBytes === null
        ? null
        : Math.max(0, quotaBytes - browserUsageBytes),
    };
  }

  async reconcile(): Promise<{ recovered: number; invalidated: number }> {
    const cache = await this.cacheStorage.open(OFFLINE_AUDIO_CACHE);
    const storedTracks = await this.database.offlineTracks.toArray();
    const records: OfflineTrackRecord[] = [];
    let recovered = 0;
    let invalidated = 0;
    for (const stored of storedTracks) {
      const parsed = OfflineTrackRecordSchema.safeParse(stored);
      if (parsed.success) {
        records.push(parsed.data);
        continue;
      }
      await cache.delete(this.cacheKey(stored.trackId));
      await this.database.transaction(
        "rw",
        this.database.offlineTracks,
        this.database.downloadQueue,
        async () => {
          await this.database.offlineTracks.delete(stored.trackId);
          await this.database.downloadQueue.where("trackId").equals(stored.trackId).delete();
        },
      );
      invalidated += 1;
    }
    const playlists = await this.database.offlinePlaylists.toArray();
    for (const stored of playlists) {
      if (OfflinePlaylistRecordSchema.safeParse(stored).success) {
        continue;
      }
      await this.database.offlinePlaylists.delete(stored.playlistId);
      invalidated += 1;
    }
    const queue = await this.database.downloadQueue.toArray();
    for (const stored of queue) {
      if (DownloadQueueRecordSchema.safeParse(stored).success) {
        continue;
      }
      await this.database.downloadQueue.delete(stored.id);
      invalidated += 1;
    }
    for (const record of records) {
      if (record.downloadState === "downloading" || record.downloadState === "pending") {
        const response = await cache.match(record.audioCacheKey);
        const valid = response
          ? await this.responseMatches(record, response)
          : false;
        if (valid) {
          await this.database.offlineTracks.put({
            ...record,
            downloadState: "completed",
            bytesReceived: record.sizeBytes,
            errorCode: undefined,
            updatedAt: this.now().toISOString(),
          });
          await this.updateQueue(record.trackId, "completed", record.sizeBytes);
          recovered += 1;
        } else {
          await cache.delete(record.audioCacheKey);
          await this.markTrackError(record, "INTERRUPTED");
          invalidated += 1;
        }
      } else if (record.downloadState === "completed") {
        try {
          await this.getVerifiedAudio(record.trackId);
        } catch {
          invalidated += 1;
        }
      }
    }
    return { recovered, invalidated };
  }

  async requestPersistentStorage(): Promise<boolean | null> {
    if (typeof navigator === "undefined" || !navigator.storage?.persist) {
      return null;
    }
    return navigator.storage.persist();
  }

  private async performDownload(
    track: PublicTrack,
    options: {
      signal?: AbortSignal;
      playlistId?: string;
      onProgress?: (progress: DownloadProgress) => void;
    },
  ): Promise<OfflineTrackRecord> {
    const cacheKey = this.cacheKey(track.id);
    const previous = await this.database.offlineTracks.get(track.id);
    if (
      previous?.downloadState === "completed"
      && previous.version === track.version
      && previous.checksum === track.checksum
      && previous.sizeBytes === track.sizeBytes
      && previous.mimeType === track.mimeType
    ) {
      try {
        await this.getVerifiedAudio(track.id);
        return OfflineTrackRecordSchema.parse(previous);
      } catch {
        // A corrupt resource is invalidated below and downloaded again.
      }
    }
    if (!this.isOnline()) {
      const error = new OfflineStorageError(
        "NETWORK_UNAVAILABLE",
        "Connect to the internet before downloading this track.",
      );
      await this.saveDownloadError(track, cacheKey, 0, options.playlistId, error.code);
      options.onProgress?.({
        trackId: track.id,
        state: "error",
        bytesReceived: 0,
        expectedBytes: track.sizeBytes,
        errorCode: error.code,
      });
      throw error;
    }

    let abortListener: (() => void) | undefined;
    try {
      await this.assertQuota(track.sizeBytes);
      const attempt = (await this.database.downloadQueue
        .where("trackId")
        .equals(track.id)
        .first())?.attempt ?? 0;
      const timestamp = this.now().toISOString();
      await this.database.transaction(
        "rw",
        this.database.offlineTracks,
        this.database.downloadQueue,
        async () => {
          await this.database.offlineTracks.put(this.createTrackRecord(
            track,
            cacheKey,
            "pending",
            0,
          ));
          await this.database.downloadQueue.put(DownloadQueueRecordSchema.parse({
            id: track.id,
            trackId: track.id,
            ...(options.playlistId ? { playlistId: options.playlistId } : {}),
            state: "pending",
            bytesReceived: 0,
            expectedBytes: track.sizeBytes,
            attempt: attempt + 1,
            createdAt: timestamp,
            updatedAt: timestamp,
          }));
        },
      );
      options.onProgress?.({
        trackId: track.id,
        state: "pending",
        bytesReceived: 0,
        expectedBytes: track.sizeBytes,
      });

      const controller = new AbortController();
      this.downloadControllers.set(track.id, controller);
      abortListener = (): void => controller.abort(options.signal?.reason);
      options.signal?.addEventListener("abort", abortListener, { once: true });
      if (options.signal?.aborted) {
        abortListener();
      }

      await this.updateTrackProgress(track, cacheKey, 0, "downloading", options.playlistId);
      const response = await this.fetcher(this.streamUrl(track.id), {
        method: "GET",
        credentials: "include",
        signal: controller.signal,
      });
      if (!response.ok) {
        throw new OfflineStorageError(
          response.status === 401 || response.status === 403
            ? "TRACK_NOT_AUTHORIZED"
            : `HTTP_${response.status}`,
          "The audio stream could not be downloaded.",
        );
      }
      const responseLength = response.headers.get("Content-Length");
      if (
        responseLength !== null
        && (!/^\d+$/.test(responseLength) || Number(responseLength) !== track.sizeBytes)
      ) {
        throw new OfflineStorageError(
          "SIZE_MISMATCH",
          "The audio stream size does not match its metadata.",
        );
      }

      const chunks: Uint8Array[] = [];
      let bytesReceived = 0;
      if (response.body) {
        const reader = response.body.getReader();
        try {
          while (true) {
            const result = await reader.read();
            if (result.done) {
              break;
            }
            if (result.value) {
              bytesReceived += result.value.byteLength;
              if (bytesReceived > track.sizeBytes) {
                throw new OfflineStorageError(
                  "SIZE_MISMATCH",
                  "The audio stream exceeded its declared size.",
                );
              }
              chunks.push(result.value);
              await this.updateTrackProgress(
                track,
                cacheKey,
                bytesReceived,
                "downloading",
                options.playlistId,
              );
              options.onProgress?.({
                trackId: track.id,
                state: "downloading",
                bytesReceived,
                expectedBytes: track.sizeBytes,
              });
            }
          }
        } finally {
          reader.releaseLock();
        }
      } else {
        const buffer = await response.arrayBuffer();
        const chunk = new Uint8Array(buffer);
        bytesReceived = chunk.byteLength;
        chunks.push(chunk);
        options.onProgress?.({
          trackId: track.id,
          state: "downloading",
          bytesReceived,
          expectedBytes: track.sizeBytes,
        });
      }

      const blobParts = chunks.map((chunk): ArrayBuffer => {
        const buffer = new ArrayBuffer(chunk.byteLength);
        new Uint8Array(buffer).set(chunk);
        return buffer;
      });
      const blob = new Blob(blobParts, { type: track.mimeType });
      if (bytesReceived !== track.sizeBytes || blob.size !== track.sizeBytes) {
        throw new OfflineStorageError(
          "SIZE_MISMATCH",
          "The downloaded audio size does not match its metadata.",
        );
      }
      if (await sha256(await blob.arrayBuffer()) !== track.checksum) {
        throw new OfflineStorageError(
          "CHECKSUM_MISMATCH",
          "The downloaded audio failed integrity verification.",
        );
      }

      const cache = await this.cacheStorage.open(OFFLINE_AUDIO_CACHE);
      await cache.put(cacheKey, new Response(blob, {
        headers: {
          "Content-Type": track.mimeType,
          "Content-Length": String(track.sizeBytes),
          "X-SoundVault-Checksum": track.checksum,
          "X-SoundVault-Version": String(track.version),
        },
      }));
      const cachedResponse = await cache.match(cacheKey);
      if (!cachedResponse || !(await this.responseMatches(
        this.createTrackRecord(track, cacheKey, "downloading", bytesReceived),
        cachedResponse,
      ))) {
        throw new OfflineStorageError(
          "CACHE_VERIFICATION_FAILED",
          "The cached audio could not be verified after writing.",
        );
      }

      const completedAt = this.now().toISOString();
      const completedTrack = this.createTrackRecord(
        track,
        cacheKey,
        "completed",
        bytesReceived,
      );
      const completedQueue = DownloadQueueRecordSchema.parse({
        id: track.id,
        trackId: track.id,
        ...(options.playlistId ? { playlistId: options.playlistId } : {}),
        state: "completed",
        bytesReceived,
        expectedBytes: track.sizeBytes,
        attempt: attempt + 1,
        createdAt: timestamp,
        updatedAt: completedAt,
      });
      await this.database.transaction(
        "rw",
        this.database.offlineTracks,
        this.database.downloadQueue,
        async () => {
          await this.database.offlineTracks.put(completedTrack);
          await this.database.downloadQueue.put(completedQueue);
        },
      );
      options.onProgress?.({
        trackId: track.id,
        state: "completed",
        bytesReceived,
        expectedBytes: track.sizeBytes,
      });
      return completedTrack;
    } catch (error: unknown) {
      const errorCode = error instanceof OfflineStorageError
        ? error.code
        : options.signal?.aborted
          ? "DOWNLOAD_CANCELLED"
          : "NETWORK_ERROR";
      const cache = await this.cacheStorage.open(OFFLINE_AUDIO_CACHE);
      await cache.delete(cacheKey);
      await this.saveDownloadError(
        track,
        cacheKey,
        (await this.database.offlineTracks.get(track.id))?.bytesReceived ?? 0,
        options.playlistId,
        errorCode,
      );
      options.onProgress?.({
        trackId: track.id,
        state: "error",
        bytesReceived: (await this.database.offlineTracks.get(track.id))?.bytesReceived ?? 0,
        expectedBytes: track.sizeBytes,
        errorCode,
      });
      if (error instanceof OfflineStorageError) {
        throw error;
      }
      throw new OfflineStorageError(
        errorCode,
        "The audio download failed.",
        { cause: error },
      );
    } finally {
      if (abortListener) {
        options.signal?.removeEventListener("abort", abortListener);
      }
    }
  }

  private async assertQuota(requiredBytes: number): Promise<void> {
    if (!Number.isSafeInteger(requiredBytes) || requiredBytes < 0) {
      throw new OfflineStorageError(
        "SIZE_UNSAFE",
        "The required storage size cannot be represented safely.",
      );
    }
    const estimate = await this.estimateStorage();
    if (
      estimate?.quota !== undefined
      && estimate.usage !== undefined
      && requiredBytes > Math.max(0, estimate.quota - estimate.usage)
    ) {
      throw new OfflineStorageError(
        "QUOTA_EXCEEDED",
        "There is not enough estimated browser storage for this download.",
      );
    }
  }

  private createTrackRecord(
    track: PublicTrack,
    audioCacheKey: string,
    downloadState: OfflineTrackRecord["downloadState"],
    bytesReceived: number,
    errorCode?: string,
  ): OfflineTrackRecord {
    return OfflineTrackRecordSchema.parse({
      trackId: track.id,
      track,
      title: track.title,
      artistName: track.artist.name,
      ...(track.album ? { albumTitle: track.album.title } : {}),
      durationMs: track.durationMs,
      mimeType: track.mimeType,
      sizeBytes: track.sizeBytes,
      checksum: track.checksum,
      version: track.version,
      downloadState,
      audioCacheKey,
      bytesReceived,
      ...(errorCode ? { errorCode } : {}),
      updatedAt: this.now().toISOString(),
    });
  }

  private async updateTrackProgress(
    track: PublicTrack,
    cacheKey: string,
    bytesReceived: number,
    state: "downloading",
    playlistId?: string,
  ): Promise<void> {
    const timestamp = this.now().toISOString();
    const currentQueue = await this.database.downloadQueue.get(track.id);
    await this.database.transaction(
      "rw",
      this.database.offlineTracks,
      this.database.downloadQueue,
      async () => {
        await this.database.offlineTracks.put(
          this.createTrackRecord(track, cacheKey, state, bytesReceived),
        );
        await this.database.downloadQueue.put(DownloadQueueRecordSchema.parse({
          id: track.id,
          trackId: track.id,
          ...(playlistId ? { playlistId } : currentQueue?.playlistId
            ? { playlistId: currentQueue.playlistId }
            : {}),
          state,
          bytesReceived,
          expectedBytes: track.sizeBytes,
          attempt: currentQueue?.attempt ?? 1,
          createdAt: currentQueue?.createdAt ?? timestamp,
          updatedAt: timestamp,
        }));
      },
    );
  }

  private async updateQueue(
    trackId: string,
    state: DownloadQueueRecord["state"],
    bytesReceived: number,
    errorCode?: string,
  ): Promise<void> {
    const queue = await this.database.downloadQueue.get(trackId);
    if (!queue) {
      return;
    }
    await this.database.downloadQueue.put(DownloadQueueRecordSchema.parse({
      ...queue,
      state,
      bytesReceived,
      ...(errorCode ? { errorCode } : {}),
      updatedAt: this.now().toISOString(),
    }));
  }

  private async saveDownloadError(
    track: PublicTrack,
    cacheKey: string,
    bytesReceived: number,
    playlistId: string | undefined,
    errorCode: string,
  ): Promise<void> {
    const existingQueue = await this.database.downloadQueue.get(track.id);
    const timestamp = this.now().toISOString();
    await this.database.transaction(
      "rw",
      this.database.offlineTracks,
      this.database.downloadQueue,
      async () => {
        await this.database.offlineTracks.put(this.createTrackRecord(
          track,
          cacheKey,
          "error",
          bytesReceived,
          errorCode,
        ));
        await this.database.downloadQueue.put(DownloadQueueRecordSchema.parse({
          id: track.id,
          trackId: track.id,
          ...(playlistId ? { playlistId } : existingQueue?.playlistId
            ? { playlistId: existingQueue.playlistId }
            : {}),
          state: "error",
          bytesReceived,
          expectedBytes: track.sizeBytes,
          attempt: existingQueue?.attempt ?? 1,
          errorCode,
          createdAt: existingQueue?.createdAt ?? timestamp,
          updatedAt: timestamp,
        }));
      },
    );
  }

  private async markTrackError(
    record: OfflineTrackRecord,
    errorCode: string,
  ): Promise<void> {
    await this.database.offlineTracks.put({
      ...record,
      downloadState: "error",
      errorCode,
      updatedAt: this.now().toISOString(),
    });
    await this.updateQueue(record.trackId, "error", record.bytesReceived, errorCode);
  }

  private async responseMatches(
    record: OfflineTrackRecord,
    response: Response,
  ): Promise<boolean> {
    const blob = await response.blob();
    return this.blobMatches(record, blob, response.headers);
  }

  private async blobMatches(
    record: OfflineTrackRecord,
    blob: Blob,
    headers: Headers,
  ): Promise<boolean> {
    const responseType = headers.get("Content-Type")?.split(";")[0]?.trim();
    const responseVersion = headers.get("X-SoundVault-Version");
    const responseChecksum = headers.get("X-SoundVault-Checksum");
    if (
      blob.size !== record.sizeBytes
      || record.track.version !== record.version
      || record.track.checksum !== record.checksum
      || record.track.sizeBytes !== record.sizeBytes
      || record.track.mimeType !== record.mimeType
      || (responseType !== undefined && responseType !== null && responseType !== record.mimeType)
      || (responseVersion !== null && responseVersion !== String(record.version))
      || (responseChecksum !== null && responseChecksum !== record.checksum)
    ) {
      return false;
    }
    return await sha256(await blob.arrayBuffer()) === record.checksum;
  }

  private streamUrl(trackId: string): string {
    if (!this.apiBaseUrl) {
      throw new OfflineStorageError("API_URL_MISSING", "The API URL is not configured.");
    }
    return new URL(
      `tracks/${encodeURIComponent(trackId)}/stream`,
      `${this.apiBaseUrl.replace(/\/+$/, "")}/`,
    ).toString();
  }

  private cacheKey(trackId: string): string {
    return new URL(
      `/__soundvault_offline/audio/${encodeURIComponent(trackId)}`,
      this.origin(),
    ).toString();
  }
}

async function sha256(data: ArrayBuffer): Promise<string> {
  if (!globalThis.crypto?.subtle) {
    throw new OfflineStorageError(
      "CRYPTO_UNAVAILABLE",
      "SHA-256 verification is unavailable in this browser context.",
    );
  }
  const digest = await globalThis.crypto.subtle.digest("SHA-256", data);
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

let offlineStorageSingleton: OfflineStorage | undefined;

export function getOfflineStorage(): OfflineStorage {
  offlineStorageSingleton ??= new OfflineStorage();
  return offlineStorageSingleton;
}
