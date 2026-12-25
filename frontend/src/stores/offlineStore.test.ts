import "fake-indexeddb/auto";

import { afterEach, describe, expect, it, vi } from "vitest";

import {
  OfflineStorage,
  SoundVaultDatabase,
  type AudioCachePort,
  type CacheStoragePort,
} from "../services/offline-storage";
import { OfflineStore } from "./offlineStore";

class EmptyCache implements AudioCachePort {
  async match(): Promise<Response | undefined> {
    return undefined;
  }

  async put(): Promise<void> {}

  async delete(): Promise<boolean> {
    return false;
  }
}

const testDatabases: SoundVaultDatabase[] = [];

describe("OfflineStore", () => {
  afterEach(async () => {
    vi.unstubAllGlobals();
    await Promise.all(testDatabases.splice(0).map(async (database) => {
      database.close();
      await database.delete();
    }));
  });

  it("keeps the app in offline mode until the lightweight connection check succeeds", async () => {
    vi.stubGlobal("navigator", { onLine: true });
    const database = new SoundVaultDatabase(`offline-store-test-${crypto.randomUUID()}`);
    await database.open();
    testDatabases.push(database);
    const cache: CacheStoragePort = {
      async open() {
        return new EmptyCache();
      },
    };
    const storage = new OfflineStorage({
      database,
      cacheStorage: cache,
      estimateStorage: async () => null,
      apiBaseUrl: "https://api.example/api",
    });
    let apiAvailable = false;
    const store = new OfflineStore(storage, async () => {
      if (!apiAvailable) {
        throw new TypeError("network unavailable");
      }
    });

    await store.initialize();
    await store.recheckConnection();
    expect(store.getSnapshot().isOnline).toBe(false);

    apiAvailable = true;
    await store.recheckConnection();
    expect(store.getSnapshot()).toMatchObject({
      isOnline: true,
      isCheckingConnection: false,
    });

  });
});
