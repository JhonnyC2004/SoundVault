import { useSyncExternalStore } from "react";

import type { PlayerState } from "../services/player-service";
import { getPlayerService } from "../services/player-service";
import type { PublicTrack } from "../schemas/track";
import type { RepeatMode } from "../services/media-session";

export const playerStore = {
  initialize(): Promise<void> {
    return getPlayerService().initialize();
  },
  getSnapshot(): PlayerState {
    return getPlayerService().getSnapshot();
  },
  subscribe(listener: () => void): () => void {
    return getPlayerService().subscribe(listener);
  },
  play(track: PublicTrack): Promise<void> {
    return getPlayerService().play(track);
  },
  setQueue(tracks: readonly PublicTrack[], startIndex = 0): Promise<void> {
    return getPlayerService().setQueue(tracks, startIndex);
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
  setFadeMultiplier(multiplier: number): void {
    getPlayerService().setFadeMultiplier(multiplier);
  },
  togglePlayback(): void {
    getPlayerService().togglePlayback();
  },
  seekBy(seconds: number): void {
    getPlayerService().seekBy(seconds);
  },
  changeVolumeBy(amount: number): void {
    getPlayerService().changeVolumeBy(amount);
  },
  toggleMute(): void {
    getPlayerService().toggleMute();
  },
  addToQueue(track: PublicTrack) {
    return getPlayerService().addToQueue(track);
  },
  restoreQueueEntry(track: PublicTrack, index: number, makeCurrent = false) {
    return getPlayerService().restoreQueueEntry(track, index, makeCurrent);
  },
  restoreQueueSnapshot(tracks: readonly PublicTrack[], activeIndex: number): void {
    getPlayerService().restoreQueueSnapshot(tracks, activeIndex);
  },
  removeFromQueue(entryId: string): Promise<void> {
    return getPlayerService().removeFromQueue(entryId);
  },
  moveQueueEntry(entryId: string, destinationIndex: number): void {
    getPlayerService().moveQueueEntry(entryId, destinationIndex);
  },
  clearQueue(): void {
    getPlayerService().clearQueue();
  },
  playEntry(entryId: string): Promise<void> {
    return getPlayerService().playEntry(entryId);
  },
  nextTrack(): void {
    getPlayerService().nextTrack();
  },
  previousTrack(): void {
    getPlayerService().previousTrack();
  },
  setShuffle(shuffle: boolean): void {
    getPlayerService().setShuffle(shuffle);
  },
  setRepeatMode(mode: RepeatMode): void {
    getPlayerService().setRepeatMode(mode);
  },
  cycleRepeatMode(): void {
    getPlayerService().cycleRepeatMode();
  },
  refreshMediaSession(): void {
    getPlayerService().refreshMediaSession();
  },
};

export function usePlayerStore(): PlayerState {
  return useSyncExternalStore(
    playerStore.subscribe,
    playerStore.getSnapshot,
    playerStore.getSnapshot,
  );
}
