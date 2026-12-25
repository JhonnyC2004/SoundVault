import { useSyncExternalStore } from "react";

import {
  getEqualizerService,
  type EqualizerPresetId,
  type EqualizerSettings,
} from "../audio/equalizer";

export const equalizerStore = {
  getSnapshot(): EqualizerSettings {
    return getEqualizerService().getSnapshot();
  },
  subscribe(listener: () => void): () => void {
    return getEqualizerService().subscribe(listener);
  },
  setEnabled(enabled: boolean): void {
    getEqualizerService().setEnabled(enabled);
  },
  selectPreset(presetId: Exclude<EqualizerPresetId, "custom">): void {
    getEqualizerService().selectPreset(presetId);
  },
  setBandGain(bandIndex: number, gainDb: number): void {
    getEqualizerService().setBandGain(bandIndex, gainDb);
  },
  setPreamp(preampDb: number): void {
    getEqualizerService().setPreamp(preampDb);
  },
  reset(): void {
    getEqualizerService().reset();
  },
};

export function useEqualizerStore(): EqualizerSettings {
  return useSyncExternalStore(
    equalizerStore.subscribe,
    equalizerStore.getSnapshot,
    equalizerStore.getSnapshot,
  );
}
