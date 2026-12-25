import type { PublicTrack } from "../schemas/track";

export interface GroupedAlbum {
  id: string;
  title: string;
  artistId: string;
  artistName: string;
  tracks: PublicTrack[];
}

export interface OfflineLibraryGroups {
  albums: GroupedAlbum[];
  singles: PublicTrack[];
}

/**
 * Groups tracks belonging to the same album when at least 2 tracks are present,
 * matching a polished offline library experience.
 */
export function groupOfflineTracksByAlbum(tracks: readonly PublicTrack[]): OfflineLibraryGroups {
  const byAlbum = new Map<string, GroupedAlbum>();
  const noAlbum: PublicTrack[] = [];

  for (const track of tracks) {
    if (!track.album) {
      noAlbum.push(track);
      continue;
    }
    const existing = byAlbum.get(track.album.id);
    if (existing) {
      existing.tracks.push(track);
    } else {
      byAlbum.set(track.album.id, {
        id: track.album.id,
        title: track.album.title,
        artistId: track.artist.id,
        artistName: track.artist.name,
        tracks: [track],
      });
    }
  }

  const albums: GroupedAlbum[] = [];
  const singles: PublicTrack[] = [...noAlbum];
  for (const group of byAlbum.values()) {
    if (group.tracks.length >= 2) {
      albums.push(group);
    } else {
      singles.push(...group.tracks);
    }
  }

  albums.sort((a, b) => a.title.localeCompare(b.title));
  return { albums, singles };
}
