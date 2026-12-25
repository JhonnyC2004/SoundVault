import { describe, expect, it } from "vitest";

import {
  DEFAULT_EQUALIZER_SETTINGS,
  EqualizerService,
  dbToLinearGain,
  loadEqualizerSettings,
  presetSettings,
  type KeyValueStorage,
} from "./equalizer";

class MemoryStorage implements KeyValueStorage {
  private readonly map = new Map<string, string>();
  getItem(key: string): string | null {
    return this.map.get(key) ?? null;
  }
  setItem(key: string, value: string): void {
    this.map.set(key, value);
  }
}

describe("equalizer", () => {
  it("converts dB to linear gain accurately", () => {
    expect(dbToLinearGain(0)).toBeCloseTo(1, 5);
    expect(dbToLinearGain(-6)).toBeCloseTo(0.5012, 3);
    expect(dbToLinearGain(6)).toBeCloseTo(1.9953, 3);
  });

  it("persists presets, band updates and reset safely", () => {
    const storage = new MemoryStorage();
    const service = new EqualizerService(storage);

    expect(service.getSnapshot()).toEqual(DEFAULT_EQUALIZER_SETTINGS);

    service.selectPreset("bass_boost");
    expect(service.getSnapshot()).toEqual(presetSettings("bass_boost", true));

    service.setBandGain(2, 9.7);
    expect(service.getSnapshot().presetId).toBe("custom");
    expect(service.getSnapshot().gains[2]).toBe(9.5);

    service.setBandGain(0, 99);
    expect(service.getSnapshot().gains[0]).toBe(12);

    const reloaded = loadEqualizerSettings(storage);
    expect(reloaded.presetId).toBe("custom");
    expect(reloaded.gains[2]).toBe(9.5);

    service.reset();
    expect(service.getSnapshot()).toEqual(DEFAULT_EQUALIZER_SETTINGS);
  });

  it("falls back to defaults on corrupted storage JSON", () => {
    const storage = new MemoryStorage();
    storage.setItem("soundvault.equalizer.v1", "{not valid json");
    expect(loadEqualizerSettings(storage)).toEqual(DEFAULT_EQUALIZER_SETTINGS);
  });
});
