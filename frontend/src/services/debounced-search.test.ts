import { afterEach, describe, expect, it, vi } from "vitest";

import type { SearchPage } from "../schemas/search";
import { DebouncedSearch } from "./debounced-search";

const emptyPage: SearchPage = { items: [], nextCursor: null };

afterEach(() => {
  vi.useRealTimers();
});

describe("DebouncedSearch", () => {
  it("waits for the debounce interval and executes only the latest query", async () => {
    vi.useFakeTimers();
    const execute = vi.fn().mockResolvedValue(emptyPage);
    const onResults = vi.fn();
    const search = new DebouncedSearch(
      execute,
      onResults,
      vi.fn(),
      vi.fn(),
    );

    search.search("first", "all");
    search.search("latest", "tracks");
    await vi.advanceTimersByTimeAsync(299);
    expect(execute).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    await Promise.resolve();

    expect(execute).toHaveBeenCalledTimes(1);
    expect(execute).toHaveBeenCalledWith(
      "latest",
      "tracks",
      expect.any(AbortSignal),
    );
    expect(onResults).toHaveBeenCalledWith(emptyPage);
    search.cancel();
  });

  it("aborts pending requests and discards results that arrive out of order", async () => {
    vi.useFakeTimers();
    const pending: Array<{
      signal: AbortSignal;
      resolve: (page: SearchPage) => void;
    }> = [];
    const onResults = vi.fn();
    const search = new DebouncedSearch(
      (_query, _type, signal) => new Promise((resolve) => {
        pending.push({ signal, resolve });
      }),
      onResults,
      vi.fn(),
      vi.fn(),
    );

    search.search("old query", "all");
    await vi.advanceTimersByTimeAsync(300);
    search.search("new query", "playlists");
    await vi.advanceTimersByTimeAsync(300);
    expect(pending).toHaveLength(2);
    expect(pending[0]?.signal.aborted).toBe(true);

    const newPage: SearchPage = {
      items: [{
        type: "artist",
        id: "00000000-0000-4000-8000-000000000001",
        name: "Latest",
      }],
      nextCursor: null,
    };
    pending[1]?.resolve(newPage);
    await Promise.resolve();
    pending[0]?.resolve(emptyPage);
    await Promise.resolve();

    expect(onResults).toHaveBeenCalledTimes(1);
    expect(onResults).toHaveBeenCalledWith(newPage);
    search.cancel();
  });
});
