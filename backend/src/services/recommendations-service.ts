import { HttpError } from "../errors/http-error.js";
import type { RecommendationsRepositoryPort } from "../repositories/recommendations-repository.js";
import type { PublicTrackRecord } from "../repositories/track-repository.js";
import { toPublicTrack, type PublicTrack } from "./track-service.js";

export interface DiscoverResponse {
  dateKey: string;
  dailyMix: PublicTrack[];
  recommended: PublicTrack[];
  becauseYouListen: {
    artist: { id: string; name: string };
    tracks: PublicTrack[];
  } | null;
}

export interface RadioResponse {
  seedTrackId: string;
  items: PublicTrack[];
}

function hashSeed(input: string): number {
  let hash = 2166136261;
  for (let index = 0; index < input.length; index += 1) {
    hash ^= input.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function deterministicShuffle<T>(items: readonly T[], seed: string): T[] {
  const result = [...items];
  let state = hashSeed(seed) || 1;
  for (let index = result.length - 1; index > 0; index -= 1) {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    const swapIndex = state % (index + 1);
    const temp = result[index]!;
    result[index] = result[swapIndex]!;
    result[swapIndex] = temp;
  }
  return result;
}

function pickTopArtist(
  history: ReadonlyArray<{ artistId: string; artistName: string }>,
): { id: string; name: string } | null {
  if (history.length === 0) {
    return null;
  }
  const counts = new Map<string, { name: string; count: number }>();
  for (const item of history) {
    const current = counts.get(item.artistId);
    if (current) {
      current.count += 1;
    } else {
      counts.set(item.artistId, { name: item.artistName, count: 1 });
    }
  }
  let topId: string | null = null;
  let topName = "";
  let topCount = 0;
  for (const [id, info] of counts.entries()) {
    if (info.count > topCount) {
      topId = id;
      topName = info.name;
      topCount = info.count;
    }
  }
  return topId ? { id: topId, name: topName } : null;
}

function formatDateKey(now: Date): string {
  return now.toISOString().slice(0, 10);
}

export class RecommendationsService {
  constructor(
    private readonly repository: RecommendationsRepositoryPort,
    private readonly now: () => Date = () => new Date(),
  ) {}

  async getDiscover(userId: string | undefined): Promise<DiscoverResponse> {
    const dateKey = formatDateKey(this.now());
    const catalog = await this.repository.listVisibleTracks(userId, 100);
    if (catalog.length === 0) {
      return {
        dateKey,
        dailyMix: [],
        recommended: [],
        becauseYouListen: null,
      };
    }

    const dailyMixRecords = deterministicShuffle(
      catalog,
      `${dateKey}:${userId ?? "guest"}:daily-mix`,
    ).slice(0, 12);

    if (!userId) {
      return {
        dateKey,
        dailyMix: dailyMixRecords.map(toPublicTrack),
        recommended: catalog.slice(0, 8).map(toPublicTrack),
        becauseYouListen: null,
      };
    }

    const [history, favoriteIds] = await Promise.all([
      this.repository.listUserHistoryArtistIds(userId, 50),
      this.repository.listUserFavoriteTrackIds(userId, 50),
    ]);

    const recentTrackIds = new Set(history.slice(0, 10).map((item) => item.trackId));
    const favoriteSet = new Set(favoriteIds);
    const topArtist = pickTopArtist(history);

    const scored = catalog.map((track) => {
      let score = 0;
      if (favoriteSet.has(track.id)) {
        score += 2;
      }
      if (topArtist && track.artist.id === topArtist.id) {
        score += 3;
      }
      if (!recentTrackIds.has(track.id)) {
        score += 1;
      }
      return { track, score };
    });
    scored.sort((a, b) => b.score - a.score || b.track.createdAt.getTime() - a.track.createdAt.getTime());

    const becauseTracks = topArtist
      ? catalog.filter((track) => track.artist.id === topArtist.id).slice(0, 8)
      : [];

    return {
      dateKey,
      dailyMix: dailyMixRecords.map(toPublicTrack),
      recommended: scored.slice(0, 8).map((entry) => toPublicTrack(entry.track)),
      becauseYouListen: topArtist && becauseTracks.length > 0
        ? { artist: topArtist, tracks: becauseTracks.map(toPublicTrack) }
        : null,
    };
  }

  async getRadio(
    seedTrackId: string,
    userId: string | undefined,
    limit = 15,
  ): Promise<RadioResponse> {
    const seed = await this.repository.findTrackSeed(seedTrackId, userId);
    if (!seed) {
      throw new HttpError(404, "TRACK_NOT_FOUND", "Pista no encontrada.");
    }
    const candidates = await this.repository.listVisibleTracks(userId, 100);
    const sameAlbum: PublicTrackRecord[] = [];
    const sameArtist: PublicTrackRecord[] = [];
    const others: PublicTrackRecord[] = [];

    for (const track of candidates) {
      if (track.id === seed.id) {
        continue;
      }
      if (seed.album && track.album?.id === seed.album.id) {
        sameAlbum.push(track);
      } else if (track.artist.id === seed.artist.id) {
        sameArtist.push(track);
      } else {
        others.push(track);
      }
    }

    const ordered = [
      ...deterministicShuffle(sameArtist, `${seed.id}:artist`),
      ...deterministicShuffle(sameAlbum, `${seed.id}:album`),
      ...deterministicShuffle(others, `${seed.id}:others`),
    ].slice(0, Math.max(1, Math.min(50, limit)));

    return {
      seedTrackId: seed.id,
      items: ordered.map(toPublicTrack),
    };
  }
}
