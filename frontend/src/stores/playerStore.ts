import { useSyncExternalStore } from "react";

import type { PlayerState } from "../services/player-service";
import { getPlayerService } from "../services/player-service";
import type { PublicTrack } from "../schemas/track";

export const playerStore = {
  getSnapshot(): PlayerState {
    return getPlayerService().getSnapshot();
  },
  subscribe(listener: () => void): () => void {
    return getPlayerService().subscribe(listener);
  },
  play(track: PublicTrack): Promise<void> {
    return getPlayerService().play(track);
  },
  pause(): void {
    getPlayerService().pause();
  },
  seek(seconds: number): void {
    getPlayerService().seek(seconds);
  },
  setVolume(volume: number): void {
    getPlayerService().setVolume(volume);
  },
};

export function usePlayerStore(): PlayerState {
  return useSyncExternalStore(
    playerStore.subscribe,
    playerStore.getSnapshot,
    playerStore.getSnapshot,
  );
}
