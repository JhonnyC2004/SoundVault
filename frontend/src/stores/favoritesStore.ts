import { useSyncExternalStore } from "react";

import { ApiRequestError } from "../services/api-client";
import { getAuthService } from "../services/auth-service";
import { getFavoriteService } from "../services/favorite-service";

export interface FavoritesState {
  ids: ReadonlySet<string>;
  loaded: boolean;
  loading: boolean;
  pendingIds: ReadonlySet<string>;
  error: string | null;
}

type Listener = () => void;

const EMPTY_SET: ReadonlySet<string> = new Set();

class FavoritesStore {
  private readonly listeners = new Set<Listener>();
  private unsubscribedAuth = false;
  private controller: AbortController | null = null;
  private loadVersion = 0;
  private state: FavoritesState = {
    ids: EMPTY_SET,
    loaded: false,
    loading: false,
    pendingIds: EMPTY_SET,
    error: null,
  };

  getSnapshot = (): FavoritesState => this.state;

  subscribe = (listener: Listener): (() => void) => {
    this.ensureAuthSync();
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  isFavorite(trackId: string): boolean {
    return this.state.ids.has(trackId);
  }

  async hydrate(force = false): Promise<void> {
    this.ensureAuthSync();
    const authStatus = getAuthService().getSnapshot().status;
    if (authStatus !== "authenticated") {
      this.clear();
      return;
    }
    if (!force && (this.state.loaded || this.state.loading)) {
      return;
    }

    this.controller?.abort();
    const controller = new AbortController();
    this.controller = controller;
    const version = ++this.loadVersion;
    this.update({ loading: true, error: null });

    try {
      const nextIds = new Set<string>();
      let cursor: string | undefined;
      for (let pageIndex = 0; pageIndex < 5; pageIndex += 1) {
        const page = await getFavoriteService().list(100, cursor, controller.signal);
        if (controller.signal.aborted || version !== this.loadVersion) {
          return;
        }
        for (const item of page.items) {
          nextIds.add(item.id);
        }
        cursor = page.nextCursor ?? undefined;
        if (!cursor) {
          break;
        }
      }
      this.update({
        ids: nextIds,
        loaded: true,
        loading: false,
        error: null,
      });
    } catch (error: unknown) {
      if (controller.signal.aborted || version !== this.loadVersion) {
        return;
      }
      if (error instanceof ApiRequestError && error.status === 401) {
        getAuthService().markUnauthenticated();
        return;
      }
      this.update({
        loading: false,
        error: error instanceof ApiRequestError
          ? error.message
          : "No se pudieron sincronizar tus favoritos.",
      });
    } finally {
      if (this.controller === controller) {
        this.controller = null;
      }
    }
  }

  async toggle(trackId: string): Promise<void> {
    if (this.state.pendingIds.has(trackId)) {
      return;
    }
    const wasFavorite = this.state.ids.has(trackId);
    const optimisticIds = new Set(this.state.ids);
    if (wasFavorite) {
      optimisticIds.delete(trackId);
    } else {
      optimisticIds.add(trackId);
    }
    const nextPending = new Set(this.state.pendingIds);
    nextPending.add(trackId);
    this.update({ ids: optimisticIds, pendingIds: nextPending, error: null });

    try {
      if (wasFavorite) {
        await getFavoriteService().remove(trackId);
      } else {
        await getFavoriteService().add(trackId);
      }
    } catch (error: unknown) {
      const rolledBack = new Set(this.state.ids);
      if (wasFavorite) {
        rolledBack.add(trackId);
      } else {
        rolledBack.delete(trackId);
      }
      this.update({ ids: rolledBack });
      if (error instanceof ApiRequestError && error.status === 401) {
        getAuthService().markUnauthenticated();
      }
      throw error;
    } finally {
      const donePending = new Set(this.state.pendingIds);
      donePending.delete(trackId);
      this.update({ pendingIds: donePending });
    }
  }

  markAdded(trackId: string): void {
    if (this.state.ids.has(trackId)) {
      return;
    }
    const nextIds = new Set(this.state.ids);
    nextIds.add(trackId);
    this.update({ ids: nextIds });
  }

  markRemoved(trackId: string): void {
    if (!this.state.ids.has(trackId)) {
      return;
    }
    const nextIds = new Set(this.state.ids);
    nextIds.delete(trackId);
    this.update({ ids: nextIds });
  }

  clear(): void {
    this.controller?.abort();
    this.controller = null;
    this.loadVersion += 1;
    this.update({
      ids: EMPTY_SET,
      loaded: false,
      loading: false,
      pendingIds: EMPTY_SET,
      error: null,
    });
  }

  private ensureAuthSync(): void {
    if (this.unsubscribedAuth) {
      return;
    }
    this.unsubscribedAuth = true;
    const authService = getAuthService();
    authService.subscribe(() => {
      const { status } = authService.getSnapshot();
      if (status === "authenticated") {
        void this.hydrate();
      } else if (status !== "checking") {
        this.clear();
      }
    });
    if (authService.getSnapshot().status === "authenticated") {
      void this.hydrate();
    }
  }

  private update(patch: Partial<FavoritesState>): void {
    this.state = { ...this.state, ...patch };
    for (const listener of this.listeners) {
      listener();
    }
  }
}

const GLOBAL_KEY = "__soundvaultFavoritesStore";

export function getFavoritesStore(): FavoritesStore {
  const host = globalThis as typeof globalThis & { [GLOBAL_KEY]?: FavoritesStore };
  host[GLOBAL_KEY] ??= new FavoritesStore();
  return host[GLOBAL_KEY];
}

export function useFavoritesStore(): FavoritesState {
  const store = getFavoritesStore();
  return useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot);
}
