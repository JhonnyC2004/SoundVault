export interface AmbientPalette {
  primary: string;
  secondary: string;
  accent: string;
  coverStart: string;
  coverEnd: string;
}

const PALETTES: readonly AmbientPalette[] = [
  {
    primary: "#0f3d2e",
    secondary: "#0a1f36",
    accent: "#1db954",
    coverStart: "#134e38",
    coverEnd: "#0c2238",
  },
  {
    primary: "#1e2e5c",
    secondary: "#2b1644",
    accent: "#60a5fa",
    coverStart: "#233c78",
    coverEnd: "#381c59",
  },
  {
    primary: "#4a1f38",
    secondary: "#1e1b3a",
    accent: "#f472b6",
    coverStart: "#612647",
    coverEnd: "#241f45",
  },
  {
    primary: "#472c15",
    secondary: "#1a2030",
    accent: "#f59e0b",
    coverStart: "#5e3819",
    coverEnd: "#1f283c",
  },
  {
    primary: "#114045",
    secondary: "#151f38",
    accent: "#2dd4bf",
    coverStart: "#145359",
    coverEnd: "#1b2847",
  },
  {
    primary: "#312054",
    secondary: "#102836",
    accent: "#a78bfa",
    coverStart: "#412a70",
    coverEnd: "#153647",
  },
];

const DEFAULT_PALETTE = PALETTES[0]!;

function hashSeed(seed: string): number {
  let hash = 2166136261;
  for (let index = 0; index < seed.length; index += 1) {
    hash ^= seed.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return Math.abs(hash);
}

/**
 * Generates a stable, WCAG-friendly dark ambient palette from a track or album
 * seed when no cover image bytes are available.
 */
export function deriveAmbientPalette(seed: string | null | undefined): AmbientPalette {
  if (!seed || seed.trim().length === 0) {
    return DEFAULT_PALETTE;
  }
  const index = hashSeed(seed.trim().toLowerCase()) % PALETTES.length;
  return PALETTES[index] ?? DEFAULT_PALETTE;
}

function clampByte(value: number): number {
  return Math.max(0, Math.min(255, Math.round(value)));
}

function toHex(r: number, g: number, b: number): string {
  return `#${clampByte(r).toString(16).padStart(2, "0")}${clampByte(g).toString(16).padStart(2, "0")}${clampByte(b).toString(16).padStart(2, "0")}`;
}

/**
 * Extracts a darkened ambient gradient palette from raw RGBA image pixels
 * (for example, read from an offscreen canvas) so white foreground text stays legible.
 */
export function extractPaletteFromRgba(
  pixels: Uint8ClampedArray | number[],
  fallbackSeed?: string,
): AmbientPalette {
  let rSum = 0;
  let gSum = 0;
  let bSum = 0;
  let count = 0;

  for (let index = 0; index + 3 < pixels.length; index += 16) {
    const alpha = pixels[index + 3] ?? 0;
    if (alpha < 128) {
      continue;
    }
    const r = pixels[index] ?? 0;
    const g = pixels[index + 1] ?? 0;
    const b = pixels[index + 2] ?? 0;
    // Skip near-black and near-white pixels so the mood stays vibrant.
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    if (max < 24 || (min > 230 && max - min < 16)) {
      continue;
    }
    rSum += r;
    gSum += g;
    bSum += b;
    count += 1;
  }

  if (count === 0) {
    return deriveAmbientPalette(fallbackSeed);
  }

  const rAvg = rSum / count;
  const gAvg = gSum / count;
  const bAvg = bSum / count;

  return {
    primary: toHex(rAvg * 0.42, gAvg * 0.42, bAvg * 0.42),
    secondary: toHex(rAvg * 0.16, gAvg * 0.18, bAvg * 0.24),
    accent: toHex(Math.min(255, rAvg * 1.15), Math.min(255, gAvg * 1.15), Math.min(255, bAvg * 1.15)),
    coverStart: toHex(rAvg * 0.58, gAvg * 0.58, bAvg * 0.58),
    coverEnd: toHex(rAvg * 0.22, gAvg * 0.24, bAvg * 0.3),
  };
}
