const STORAGE_KEY = "soundvault.searchHistory.v1";
export const MAX_SEARCH_HISTORY = 12;

export interface SearchHistoryStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

function browserStorage(): SearchHistoryStorage | null {
  try {
    return typeof localStorage !== "undefined" ? localStorage : null;
  } catch {
    return null;
  }
}

export function loadSearchHistory(
  storage: SearchHistoryStorage | null = browserStorage(),
): string[] {
  if (!storage) {
    return [];
  }
  try {
    const raw = storage.getItem(STORAGE_KEY);
    if (!raw) {
      return [];
    }
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      return [];
    }
    return parsed
      .filter((item): item is string => typeof item === "string" && item.trim().length > 0)
      .slice(0, MAX_SEARCH_HISTORY);
  } catch {
    return [];
  }
}

export function addSearchHistory(
  query: string,
  storage: SearchHistoryStorage | null = browserStorage(),
): string[] {
  const cleaned = query.trim();
  if (!cleaned) {
    return loadSearchHistory(storage);
  }
  const lowered = cleaned.toLowerCase();
  const next = [
    cleaned,
    ...loadSearchHistory(storage).filter((item) => item.toLowerCase() !== lowered),
  ].slice(0, MAX_SEARCH_HISTORY);
  try {
    storage?.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore quota errors cleanly.
  }
  return next;
}

export function removeSearchHistoryItem(
  query: string,
  storage: SearchHistoryStorage | null = browserStorage(),
): string[] {
  const lowered = query.trim().toLowerCase();
  const next = loadSearchHistory(storage).filter((item) => item.toLowerCase() !== lowered);
  try {
    storage?.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore quota errors cleanly.
  }
  return next;
}

export function clearSearchHistory(
  storage: SearchHistoryStorage | null = browserStorage(),
): void {
  try {
    storage?.removeItem(STORAGE_KEY);
  } catch {
    // Ignore quota errors cleanly.
  }
}
