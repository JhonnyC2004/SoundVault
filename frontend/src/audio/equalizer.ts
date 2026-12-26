import { z } from "zod";

export const EQ_BANDS = [
  { id: "sub", frequency: 60, label: "60 Hz", type: "lowshelf" as const },
  { id: "low", frequency: 230, label: "230 Hz", type: "peaking" as const },
  { id: "mid", frequency: 910, label: "910 Hz", type: "peaking" as const },
  { id: "highMid", frequency: 3600, label: "3.6 kHz", type: "peaking" as const },
  { id: "high", frequency: 14000, label: "14 kHz", type: "highshelf" as const },
] as const;

export const EQ_MIN_GAIN_DB = -12;
export const EQ_MAX_GAIN_DB = 12;
export const EQ_MIN_PREAMP_DB = -6;
export const EQ_MAX_PREAMP_DB = 6;
const STORAGE_KEY = "soundvault.equalizer.v1";

export const EqualizerPresetIdSchema = z.enum([
  "flat",
  "bass_boost",
  "vocal",
  "electronic",
  "rock",
  "acoustic",
  "custom",
]);

export type EqualizerPresetId = z.infer<typeof EqualizerPresetIdSchema>;

export const EqualizerSettingsSchema = z.object({
  enabled: z.boolean(),
  presetId: EqualizerPresetIdSchema,
  gains: z.array(z.number().min(EQ_MIN_GAIN_DB).max(EQ_MAX_GAIN_DB)).length(EQ_BANDS.length),
  preampDb: z.number().min(EQ_MIN_PREAMP_DB).max(EQ_MAX_PREAMP_DB),
}).strict();

export type EqualizerSettings = z.infer<typeof EqualizerSettingsSchema>;

export interface EqualizerPreset {
  id: Exclude<EqualizerPresetId, "custom">;
  label: string;
  gains: readonly [number, number, number, number, number];
  preampDb: number;
}

export const EQUALIZER_PRESETS: readonly EqualizerPreset[] = [
  { id: "flat", label: "Plano", gains: [0, 0, 0, 0, 0], preampDb: 0 },
  { id: "bass_boost", label: "Graves", gains: [6, 4, 0, -1, 1], preampDb: -2 },
  { id: "vocal", label: "Vocal", gains: [-2, 0, 4, 3, 1], preampDb: 0 },
  { id: "electronic", label: "Electrónica", gains: [5, 2, -1, 3, 4], preampDb: -2 },
  { id: "rock", label: "Rock", gains: [4, 2, -1, 2, 4], preampDb: -1 },
  { id: "acoustic", label: "Acústico", gains: [2, 1, 2, 3, 2], preampDb: 0 },
];

export const DEFAULT_EQUALIZER_SETTINGS: EqualizerSettings = {
  enabled: false,
  presetId: "flat",
  gains: [0, 0, 0, 0, 0],
  preampDb: 0,
};

export function dbToLinearGain(db: number): number {
  return Math.pow(10, db / 20);
}

export function clampGain(db: number): number {
  if (!Number.isFinite(db)) {
    return 0;
  }
  return Math.max(EQ_MIN_GAIN_DB, Math.min(EQ_MAX_GAIN_DB, Math.round(db * 2) / 2));
}

export function clampPreamp(db: number): number {
  if (!Number.isFinite(db)) {
    return 0;
  }
  return Math.max(EQ_MIN_PREAMP_DB, Math.min(EQ_MAX_PREAMP_DB, Math.round(db * 2) / 2));
}

export function presetSettings(
  presetId: Exclude<EqualizerPresetId, "custom">,
  enabled = true,
): EqualizerSettings {
  const preset = EQUALIZER_PRESETS.find((item) => item.id === presetId) ?? EQUALIZER_PRESETS[0]!;
  return {
    enabled,
    presetId: preset.id,
    gains: [...preset.gains],
    preampDb: preset.preampDb,
  };
}

export interface KeyValueStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

function getBrowserStorage(): KeyValueStorage | null {
  try {
    return typeof localStorage !== "undefined" ? localStorage : null;
  } catch {
    return null;
  }
}

export function loadEqualizerSettings(
  storage: KeyValueStorage | null = getBrowserStorage(),
): EqualizerSettings {
  if (!storage) {
    return { ...DEFAULT_EQUALIZER_SETTINGS, gains: [...DEFAULT_EQUALIZER_SETTINGS.gains] };
  }
  try {
    const raw = storage.getItem(STORAGE_KEY);
    if (!raw) {
      return { ...DEFAULT_EQUALIZER_SETTINGS, gains: [...DEFAULT_EQUALIZER_SETTINGS.gains] };
    }
    const parsed = EqualizerSettingsSchema.safeParse(JSON.parse(raw));
    if (parsed.success) {
      return parsed.data;
    }
  } catch {
    // Ignore corrupted persisted settings and return defaults.
  }
  return { ...DEFAULT_EQUALIZER_SETTINGS, gains: [...DEFAULT_EQUALIZER_SETTINGS.gains] };
}

export function saveEqualizerSettings(
  settings: EqualizerSettings,
  storage: KeyValueStorage | null = getBrowserStorage(),
): void {
  if (!storage) {
    return;
  }
  try {
    storage.setItem(STORAGE_KEY, JSON.stringify(EqualizerSettingsSchema.parse(settings)));
  } catch {
    // Ignore storage quota errors cleanly.
  }
}

type EqualizerListener = (settings: EqualizerSettings) => void;

export class EqualizerService {
  private settings: EqualizerSettings;
  private readonly listeners = new Set<EqualizerListener>();
  private readonly sourceNodes = new WeakMap<HTMLMediaElement, MediaElementAudioSourceNode>();
  private audioContext: AudioContext | null = null;
  private sourceNode: MediaElementAudioSourceNode | null = null;
  private filters: BiquadFilterNode[] = [];
  private preampNode: GainNode | null = null;
  private attachedElement: HTMLMediaElement | null = null;

  constructor(private readonly storage: KeyValueStorage | null = getBrowserStorage()) {
    this.settings = loadEqualizerSettings(storage);
  }

  getSnapshot = (): EqualizerSettings => this.settings;

  subscribe = (listener: EqualizerListener): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  attachMediaElement(element: HTMLMediaElement | null): void {
    if (!element || element === this.attachedElement) {
      return;
    }
    if (typeof AudioContext === "undefined") {
      return;
    }
    try {
      const context = this.audioContext ?? new AudioContext();
      this.audioContext = context;

      if (this.filters.length === 0 || !this.preampNode) {
        this.filters = EQ_BANDS.map((band) => {
          const filter = context.createBiquadFilter();
          filter.type = band.type;
          filter.frequency.value = band.frequency;
          filter.Q.value = band.type === "peaking" ? 1.1 : 0.7;
          return filter;
        });
        this.preampNode = context.createGain();
        let current: AudioNode = this.filters[0]!;
        for (let index = 1; index < this.filters.length; index += 1) {
          current.connect(this.filters[index]!);
          current = this.filters[index]!;
        }
        current.connect(this.preampNode);
        this.preampNode.connect(context.destination);
      }

      if (this.sourceNode) {
        this.sourceNode.disconnect();
      }

      let nextSource = this.sourceNodes.get(element);
      if (!nextSource) {
        nextSource = context.createMediaElementSource(element);
        this.sourceNodes.set(element, nextSource);
      }
      nextSource.connect(this.filters[0]!);
      this.sourceNode = nextSource;
      this.attachedElement = element;
      this.applyGraph();
    } catch (error: unknown) {
      // Keep direct element playback working if Web Audio cannot attach.
      console.warn("Web Audio equalizer unavailable.", error);
    }
  }

  resumeIfNeeded(): void {
    if (this.audioContext && this.audioContext.state === "suspended") {
      void this.audioContext.resume().catch(() => {
        // Autoplay policy may keep context suspended until next gesture.
      });
    }
  }

  setEnabled(enabled: boolean): void {
    this.update({ ...this.settings, enabled });
  }

  selectPreset(presetId: Exclude<EqualizerPresetId, "custom">): void {
    this.update(presetSettings(presetId, true));
  }

  setBandGain(bandIndex: number, gainDb: number): void {
    if (!Number.isInteger(bandIndex) || bandIndex < 0 || bandIndex >= EQ_BANDS.length) {
      return;
    }
    const gains = [...this.settings.gains];
    gains[bandIndex] = clampGain(gainDb);
    this.update({
      ...this.settings,
      enabled: true,
      presetId: "custom",
      gains,
    });
  }

  setPreamp(preampDb: number): void {
    this.update({
      ...this.settings,
      preampDb: clampPreamp(preampDb),
    });
  }

  reset(): void {
    this.update(presetSettings("flat", false));
  }

  private update(next: EqualizerSettings): void {
    this.settings = next;
    saveEqualizerSettings(next, this.storage);
    this.applyGraph();
    for (const listener of this.listeners) {
      listener(this.settings);
    }
  }

  private applyGraph(): void {
    const active = this.settings.enabled;
    this.filters.forEach((filter, index) => {
      filter.gain.value = active ? (this.settings.gains[index] ?? 0) : 0;
    });
    if (this.preampNode) {
      this.preampNode.gain.value = active ? dbToLinearGain(this.settings.preampDb) : 1;
    }
  }
}

let equalizerSingleton: EqualizerService | undefined;

export function getEqualizerService(): EqualizerService {
  equalizerSingleton ??= new EqualizerService();
  return equalizerSingleton;
}
