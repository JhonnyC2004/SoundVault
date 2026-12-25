import { z } from "zod";

const STORAGE_KEY = "soundvault.crossfade.v1";

export const CrossfadeSettingsSchema = z.object({
  enabled: z.boolean(),
  durationSeconds: z.number().int().min(1).max(12),
}).strict();

export type CrossfadeSettings = z.infer<typeof CrossfadeSettingsSchema>;

export const DEFAULT_CROSSFADE_SETTINGS: CrossfadeSettings = {
  enabled: false,
  durationSeconds: 4,
};

interface KeyValueStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

function browserStorage(): KeyValueStorage | null {
  try {
    return typeof localStorage !== "undefined" ? localStorage : null;
  } catch {
    return null;
  }
}

export function loadCrossfadeSettings(
  storage: KeyValueStorage | null = browserStorage(),
): CrossfadeSettings {
  if (!storage) {
    return { ...DEFAULT_CROSSFADE_SETTINGS };
  }
  try {
    const raw = storage.getItem(STORAGE_KEY);
    if (!raw) {
      return { ...DEFAULT_CROSSFADE_SETTINGS };
    }
    const parsed = CrossfadeSettingsSchema.safeParse(JSON.parse(raw));
    if (parsed.success) {
      return parsed.data;
    }
  } catch {
    // Ignore corrupted persisted settings.
  }
  return { ...DEFAULT_CROSSFADE_SETTINGS };
}

export function saveCrossfadeSettings(
  settings: CrossfadeSettings,
  storage: KeyValueStorage | null = browserStorage(),
): void {
  if (!storage) {
    return;
  }
  try {
    storage.setItem(STORAGE_KEY, JSON.stringify(CrossfadeSettingsSchema.parse(settings)));
  } catch {
    // Ignore quota errors cleanly.
  }
}

/**
 * Equal-power fade-out gain curve for the tail of a track.
 * `progress` ranges from 0 (start of fade window) to 1 (end of track).
 */
export function computeFadeOutGain(progress: number): number {
  const clamped = Math.max(0, Math.min(1, progress));
  return Number(Math.cos(clamped * (Math.PI / 2)).toFixed(4));
}

/**
 * Equal-power fade-in gain curve for the start of the next track.
 */
export function computeFadeInGain(progress: number): number {
  const clamped = Math.max(0, Math.min(1, progress));
  return Number(Math.sin(clamped * (Math.PI / 2)).toFixed(4));
}
