import { SearchItemSchema, type SearchPage, type SearchType } from "../schemas/search";
import type { OfflineTrackRecord } from "../schemas/offline";

export function searchOfflineTracks(
  tracks: OfflineTrackRecord[],
  query: string,
  type: SearchType,
): SearchPage {
  const normalizedQuery = query.trim().toLocaleLowerCase();
  if (
    normalizedQuery.length < 2
    || (type !== "all" && type !== "tracks")
  ) {
    return { items: [], nextCursor: null };
  }
  const items = tracks
    .filter(({ downloadState }) => downloadState === "completed")
    .map(({ track }) => track)
    .filter((track) => [
      track.title,
      track.artist.name,
      track.album?.title ?? "",
    ].some((value) => value.toLocaleLowerCase().includes(normalizedQuery)))
    .map((track) => SearchItemSchema.parse({ ...track, type: "track" }));
  return { items, nextCursor: null };
}
