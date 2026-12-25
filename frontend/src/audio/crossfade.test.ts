import { describe, expect, it } from "vitest";

import {
  DEFAULT_CROSSFADE_SETTINGS,
  computeFadeInGain,
  computeFadeOutGain,
  loadCrossfadeSettings,
  saveCrossfadeSettings,
} from "./crossfade";

describe("crossfade", () => {
  it("computes equal-power fade-in and fade-out curves cleanly", () => {
    expect(computeFadeOutGain(0)).toBeCloseTo(1, 3);
    expect(computeFadeOutGain(1)).toBeCloseTo(0, 3);
    expect(computeFadeInGain(0)).toBeCloseTo(0, 3);
    expect(computeFadeInGain(1)).toBeCloseTo(1, 3);
    // Equal-power midpoint: cos²(pi/4) + sin²(pi/4) == 1
    const midOut = computeFadeOutGain(0.5);
    const midIn = computeFadeInGain(0.5);
    expect(midOut * midOut + midIn * midIn).toBeCloseTo(1, 2);
  });

  it("persists and recovers validated settings", () => {
    const map = new Map<string, string>();
    const storage = {
      getItem: (key: string) => map.get(key) ?? null,
      setItem: (key: string, value: string) => {
        map.set(key, value);
      },
    };
    expect(loadCrossfadeSettings(storage)).toEqual(DEFAULT_CROSSFADE_SETTINGS);
    saveCrossfadeSettings({ enabled: true, durationSeconds: 6 }, storage);
    expect(loadCrossfadeSettings(storage)).toEqual({ enabled: true, durationSeconds: 6 });
  });
});
