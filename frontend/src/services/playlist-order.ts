export type PlaylistOrderResult<T> =
  | { ok: true; items: T[] }
  | { ok: false; items: T[]; error: unknown };

export async function persistPlaylistOrder<T>(
  current: readonly T[],
  sourceIndex: number,
  destinationIndex: number,
  getId: (item: T) => string,
  persist: (trackIds: string[]) => Promise<void>,
): Promise<PlaylistOrderResult<T>> {
  if (
    sourceIndex < 0
    || sourceIndex >= current.length
    || destinationIndex < 0
    || destinationIndex >= current.length
  ) {
    return {
      ok: false,
      items: [...current],
      error: new RangeError("Playlist track position is out of range."),
    };
  }
  const next = [...current];
  const [moved] = next.splice(sourceIndex, 1);
  if (!moved) {
    return {
      ok: false,
      items: [...current],
      error: new RangeError("Playlist track position is out of range."),
    };
  }
  next.splice(destinationIndex, 0, moved);

  try {
    await persist(next.map(getId));
    return { ok: true, items: next };
  } catch (error: unknown) {
    return { ok: false, items: [...current], error };
  }
}
