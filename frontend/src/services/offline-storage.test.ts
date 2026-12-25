import "fake-indexeddb/auto";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { PublicTrack } from "../schemas/track";
import {
  OFFLINE_AUDIO_CACHE,
  OfflineStorage,
  SoundVaultDatabase,
  type AudioCachePort,
  type CacheStoragePort,
} from "./offline-storage";

const audioBytes = new TextEncoder().encode("authorized demo audio");
const testDatabases: SoundVaultDatabase[] = [];

async function checksum(bytes: Uint8Array): Promise<string> {
  const buffer = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(buffer).set(bytes);
  const hash = await crypto.subtle.digest("SHA-256", buffer);
  return Array.from(new Uint8Array(hash), (byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

async function makeTrack(): Promise<PublicTrack> {
  return {
    id: "00000000-0000-4000-8000-000000000101",
    title: "Offline demo",
    durationMs: 1200,
    mimeType: "audio/wav",
    sizeBytes: audioBytes.byteLength,
    checksum: await checksum(audioBytes),
    version: 1,
    licenseName: "CC0-1.0",
    sourceAttribution: null,
    artist: {
      id: "00000000-0000-4000-8000-000000000102",
      name: "Test artist",
    },
    album: null,
    coverUrl: null,
    createdAt: "2026-01-01T00:00:00.000Z",
  };
}

class MemoryCache implements AudioCachePort {
  readonly entries = new Map<string, Response>();

  async match(request: string): Promise<Response | undefined> {
    return this.entries.get(request)?.clone();
  }

  async put(request: string, response: Response): Promise<void> {
    this.entries.set(request, response.clone());
  }

  async delete(request: string): Promise<boolean> {
    return this.entries.delete(request);
  }
}

class MemoryCacheStorage implements CacheStoragePort {
  readonly cache = new MemoryCache();

  async open(name: string): Promise<AudioCachePort> {
    expect(name).toBe(OFFLINE_AUDIO_CACHE);
    return this.cache;
  }
}

async function createStorage(options: {
  fetcher?: typeof fetch;
  estimate?: { usage?: number; quota?: number } | null;
  isOnline?: () => boolean;
} = {}) {
  const database = new SoundVaultDatabase(`soundvault-offline-test-${crypto.randomUUID()}`);
  await database.open();
  testDatabases.push(database);
  const cacheStorage = new MemoryCacheStorage();
  const fetcher = options.fetcher ?? (async () => new Response(audioBytes, {
    status: 200,
    headers: {
      "Content-Type": "audio/wav",
      "Content-Length": String(audioBytes.byteLength),
    },
  }));
  const storage = new OfflineStorage({
    database,
    cacheStorage,
    fetcher,
    estimateStorage: async () => options.estimate ?? null,
    isOnline: options.isOnline ?? (() => true),
    apiBaseUrl: "https://api.example/api",
    origin: () => "https://app.example",
  });
  return { database, cacheStorage, storage };
}

describe("OfflineStorage", () => {
  afterEach(async () => {
    await Promise.all(testDatabases.splice(0).map(async (database) => {
      database.close();
      await database.delete();
    }));
  });

  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("persists bytes and marks a track complete only after size and checksum verification", async () => {
    const fetcher = vi.fn<typeof fetch>(async () => new Response(audioBytes, {
      status: 200,
      headers: { "Content-Length": String(audioBytes.byteLength) },
    }));
    const { database, cacheStorage, storage } = await createStorage({ fetcher });
    const track = await makeTrack();
    const progress: string[] = [];

    const record = await storage.downloadTrack(track, {
      onProgress: ({ state }) => progress.push(state),
    });

    expect(record.downloadState).toBe("completed");
    expect(record.bytesReceived).toBe(audioBytes.byteLength);
    expect(await (await cacheStorage.cache.match(record.audioCacheKey))?.text())
      .toBe("authorized demo audio");
    expect((await database.downloadQueue.get(track.id))?.state).toBe("completed");
    expect(progress).toEqual(["pending", "downloading", "completed"]);
    expect(fetcher).toHaveBeenCalledWith(
      `https://api.example/api/tracks/${track.id}/stream`,
      expect.objectContaining({ credentials: "include" }),
    );
  });

  it("re-downloads completed audio when the server advertises a different version", async () => {
    const fetcher = vi.fn<typeof fetch>(async () => new Response(audioBytes, {
      status: 200,
      headers: { "Content-Length": String(audioBytes.byteLength) },
    }));
    const { storage } = await createStorage({ fetcher });
    const track = await makeTrack();

    await storage.downloadTrack(track);
    const updatedTrack = { ...track, version: track.version + 1 };
    const updatedRecord = await storage.downloadTrack(updatedTrack);

    expect(fetcher).toHaveBeenCalledTimes(2);
    expect(updatedRecord.version).toBe(updatedTrack.version);
    expect(updatedRecord.track.version).toBe(updatedTrack.version);
  });

  it("rejects a download before network access when the estimated quota is insufficient", async () => {
    const fetcher = vi.fn<typeof fetch>();
    const { database, storage } = await createStorage({
      fetcher,
      estimate: { usage: 95, quota: 100 },
    });

    await expect(storage.downloadTrack(await makeTrack()))
      .rejects.toMatchObject({ code: "QUOTA_EXCEEDED" });

    expect(fetcher).not.toHaveBeenCalled();
    expect((await database.offlineTracks.toArray())[0]?.downloadState).toBe("error");
    expect((await database.downloadQueue.toArray())[0]?.errorCode).toBe("QUOTA_EXCEEDED");
  });

  it("does not accept bytes with a mismatching checksum", async () => {
    const { database, cacheStorage, storage } = await createStorage({
      fetcher: async () => new Response(
        new TextEncoder().encode("x".repeat(audioBytes.byteLength)),
        {
        status: 200,
        },
      ),
    });
    const track = await makeTrack();

    await expect(storage.downloadTrack(track))
      .rejects.toMatchObject({ code: "CHECKSUM_MISMATCH" });

    expect(cacheStorage.cache.entries.size).toBe(0);
    expect((await database.offlineTracks.get(track.id))?.downloadState).toBe("error");
  });

  it("removes the cache entry, metadata and queued task when deleting a download", async () => {
    const { database, cacheStorage, storage } = await createStorage();
    const track = await makeTrack();
    const record = await storage.downloadTrack(track);

    await storage.deleteTrack(track.id);

    expect(await database.offlineTracks.get(track.id)).toBeUndefined();
    expect(await database.downloadQueue.get(track.id)).toBeUndefined();
    expect(await cacheStorage.cache.match(record.audioCacheKey)).toBeUndefined();
  });

  it("records network failures without leaving cached bytes", async () => {
    const fetcher = vi.fn<typeof fetch>(async () => {
      throw new TypeError("network unavailable");
    });
    const { database, cacheStorage, storage } = await createStorage({ fetcher });
    const track = await makeTrack();

    await expect(storage.downloadTrack(track))
      .rejects.toMatchObject({ code: "NETWORK_ERROR" });

    expect((await database.offlineTracks.get(track.id))?.errorCode).toBe("NETWORK_ERROR");
    expect((await database.downloadQueue.get(track.id))?.state).toBe("error");
    expect(cacheStorage.cache.entries.size).toBe(0);
  });

  it("downloads a playlist once per unique track with at most two concurrent transfers", async () => {
    let activeTransfers = 0;
    let peakTransfers = 0;
    const fetcher = vi.fn<typeof fetch>(async () => {
      activeTransfers += 1;
      peakTransfers = Math.max(peakTransfers, activeTransfers);
      await new Promise((resolve) => setTimeout(resolve, 10));
      activeTransfers -= 1;
      return new Response(audioBytes, {
        status: 200,
        headers: { "Content-Length": String(audioBytes.byteLength) },
      });
    });
    const { database, storage } = await createStorage({ fetcher });
    const track = await makeTrack();
    const secondTrack: PublicTrack = {
      ...track,
      id: "00000000-0000-4000-8000-000000000103",
    };
    const playlistId = "00000000-0000-4000-8000-000000000104";
    const progress: number[] = [];

    await storage.downloadPlaylist({
      id: playlistId,
      name: "Offline playlist",
      visibility: "PRIVATE",
      updatedAt: "2026-01-01T00:00:00.000Z",
    }, [track, secondTrack, track], ({ completed }) => progress.push(completed));

    expect(fetcher).toHaveBeenCalledTimes(2);
    expect(peakTransfers).toBeLessThanOrEqual(2);
    expect((await database.offlinePlaylists.get(playlistId))?.downloadState)
      .toBe("completed");
    expect((await database.offlinePlaylists.get(playlistId))?.expectedTrackCount).toBe(2);
    expect(progress.at(-1)).toBe(2);
  });

  it("reconciles an interrupted write only when the cached bytes verify", async () => {
    const { database, cacheStorage, storage } = await createStorage();
    const track = await makeTrack();
    const key = "https://app.example/__soundvault_offline/audio/test";
    await database.offlineTracks.put({
      trackId: track.id,
      track,
      title: track.title,
      artistName: track.artist.name,
      durationMs: track.durationMs,
      mimeType: track.mimeType,
      sizeBytes: track.sizeBytes,
      checksum: track.checksum,
      version: track.version,
      downloadState: "downloading",
      audioCacheKey: key,
      bytesReceived: track.sizeBytes,
      updatedAt: new Date().toISOString(),
    });
    await cacheStorage.cache.put(key, new Response(audioBytes));

    await expect(storage.reconcile()).resolves.toEqual({ recovered: 1, invalidated: 0 });
    expect((await database.offlineTracks.get(track.id))?.downloadState).toBe("completed");
  });
});
