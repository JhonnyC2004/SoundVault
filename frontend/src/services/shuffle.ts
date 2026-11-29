export interface ShuffleEntry {
  entryId: string;
  trackId: string;
}

export function fisherYates<T>(
  values: readonly T[],
  random: () => number = Math.random,
): T[] {
  const shuffled = [...values];
  for (let index = shuffled.length - 1; index > 0; index -= 1) {
    const sample = random();
    if (!Number.isFinite(sample) || sample < 0 || sample >= 1) {
      throw new RangeError("The random source must return a value in [0, 1).");
    }
    const swapIndex = Math.floor(sample * (index + 1));
    [shuffled[index], shuffled[swapIndex]] = [shuffled[swapIndex], shuffled[index]];
  }
  return shuffled;
}

export function shuffleWithoutImmediateRepeat<T extends ShuffleEntry>(
  values: readonly T[],
  lastTrackId: string | null,
  random: () => number = Math.random,
): T[] {
  const shuffled = fisherYates(values, random);
  if (
    shuffled.length > 1
    && lastTrackId !== null
    && shuffled[0].trackId === lastTrackId
  ) {
    const differentTrackIndex = shuffled.findIndex(
      (entry, index) => index > 0 && entry.trackId !== lastTrackId,
    );
    if (differentTrackIndex > 0) {
      [shuffled[0], shuffled[differentTrackIndex]] = [
        shuffled[differentTrackIndex],
        shuffled[0],
      ];
    }
  }
  return shuffled;
}
