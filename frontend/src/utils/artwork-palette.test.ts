import { describe, expect, it } from "vitest";

import {
  deriveAmbientPalette,
  extractPaletteFromRgba,
} from "./artwork-palette";

describe("artwork-palette", () => {
  it("returns a deterministic palette for the same seed", () => {
    const first = deriveAmbientPalette("album-midnight-echo");
    const second = deriveAmbientPalette("album-midnight-echo");
    expect(first).toEqual(second);
    expect(first.primary).toMatch(/^#[0-9a-f]{6}$/);
    expect(first.accent).toMatch(/^#[0-9a-f]{6}$/);
  });

  it("extracts a darkened legible palette from vibrant RGBA pixels", () => {
    const pixels = new Uint8ClampedArray(64 * 4);
    for (let index = 0; index < pixels.length; index += 4) {
      pixels[index] = 40;
      pixels[index + 1] = 200;
      pixels[index + 2] = 120;
      pixels[index + 3] = 255;
    }
    const palette = extractPaletteFromRgba(pixels, "fallback");
    expect(palette.primary).toMatch(/^#[0-9a-f]{6}$/);
    expect(palette.coverStart).not.toEqual(palette.coverEnd);
    expect(palette.accent).toMatch(/^#[0-9a-f]{6}$/);
  });

  it("falls back when pixels are empty or transparent", () => {
    const transparent = new Uint8ClampedArray(16 * 4);
    expect(extractPaletteFromRgba(transparent, "demo-seed")).toEqual(
      deriveAmbientPalette("demo-seed"),
    );
  });
});
