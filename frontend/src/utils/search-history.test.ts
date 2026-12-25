import { describe, expect, it } from "vitest";

import {
  MAX_SEARCH_HISTORY,
  addSearchHistory,
  clearSearchHistory,
  loadSearchHistory,
  removeSearchHistoryItem,
  type SearchHistoryStorage,
} from "./search-history";

class MemoryStorage implements SearchHistoryStorage {
  private readonly map = new Map<string, string>();
  getItem(key: string): string | null {
    return this.map.get(key) ?? null;
  }
  setItem(key: string, value: string): void {
    this.map.set(key, value);
  }
  removeItem(key: string): void {
    this.map.delete(key);
  }
}

describe("search-history", () => {
  it("deduplicates case-insensitively and caps at 12 recent queries", () => {
    const storage = new MemoryStorage();
    for (let index = 1; index <= 15; index += 1) {
      addSearchHistory(`query ${index}`, storage);
    }
    const list = loadSearchHistory(storage);
    expect(list).toHaveLength(MAX_SEARCH_HISTORY);
    expect(list[0]).toBe("query 15");

    addSearchHistory("QUERY 12", storage);
    const updated = loadSearchHistory(storage);
    expect(updated[0]).toBe("QUERY 12");
    expect(updated.filter((item) => item.toLowerCase() === "query 12")).toHaveLength(1);

    removeSearchHistoryItem("QUERY 12", storage);
    expect(loadSearchHistory(storage).some((item) => item.toLowerCase() === "query 12")).toBe(false);

    clearSearchHistory(storage);
    expect(loadSearchHistory(storage)).toEqual([]);
  });
});
