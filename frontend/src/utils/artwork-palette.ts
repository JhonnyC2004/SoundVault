export interface AmbientPalette {
  primary: string;
  secondary: string;
  accent: string;
  coverStart: string;
  coverEnd: string;
}

const PALETTES: readonly AmbientPalette[] = [
  {
    primary: "#2c2418",
    secondary: "#17181d",
    accent: "#d4a359",
    coverStart: "#3f3220",
    coverEnd: "#191b22",
  },
  {
    primary: "#1e2738",
    secondary: "#15171e",
    accent: "#8aa6c9",
    coverStart: "#2a374f",
    coverEnd: "#181c26",
  },
  {
    primary: "#362028",
    secondary: "#18161d",
    accent: "#c98b9b",
    coverStart: "#492b36",
    coverEnd: "#1e1a24",
  },
  {
    primary: "#3a291a",
    secondary: "#191716",
    accent: "#d89f5c",
    coverStart: "#4f3722",
    coverEnd: "#1e1c1f",
  },
  {
    primary: "#1c2e2b",
    secondary: "#15191c",
    accent: "#7db892",
    coverStart: "#263f3b",
    coverEnd: "#181e22",
  },
  {
    primary: "#2a2338",
    secondary: "#16171d",
    accent: "#a596c4",
    coverStart: "#382f4c",
    coverEnd: "#1b1d26",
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
