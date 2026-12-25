import type { LyricsFormat, LyricsSource, Prisma } from "@prisma/client";

import { prisma } from "../db/prisma.js";

export const trackLyricsSelect = {
  id: true,
  trackId: true,
  format: true,
  content: true,
  language: true,
  source: true,
  syncOffsetMs: true,
  updatedAt: true,
} satisfies Prisma.TrackLyricsSelect;

export type TrackLyricsRecord = Prisma.TrackLyricsGetPayload<{
  select: typeof trackLyricsSelect;
}>;

export interface UpsertLyricsInput {
  trackId: string;
  format: LyricsFormat;
  content: string;
  language: string;
  source: LyricsSource;
  syncOffsetMs: number;
}

export class LyricsRepository {
  findByTrackId(trackId: string): Promise<TrackLyricsRecord | null> {
    return prisma.trackLyrics.findUnique({
      where: { trackId },
      select: trackLyricsSelect,
    });
  }

  upsert(input: UpsertLyricsInput): Promise<TrackLyricsRecord> {
    return prisma.trackLyrics.upsert({
      where: { trackId: input.trackId },
      create: {
        trackId: input.trackId,
        format: input.format,
        content: input.content,
        language: input.language,
        source: input.source,
        syncOffsetMs: input.syncOffsetMs,
      },
      update: {
        format: input.format,
        content: input.content,
        language: input.language,
        source: input.source,
        syncOffsetMs: input.syncOffsetMs,
      },
      select: trackLyricsSelect,
    });
  }

  async deleteByTrackId(trackId: string): Promise<boolean> {
    const result = await prisma.trackLyrics.deleteMany({
      where: { trackId },
    });
    return result.count > 0;
  }

  async findTrackForLyrics(trackId: string): Promise<{
    id: string;
    title: string;
    visibility: "PUBLIC" | "PRIVATE";
    uploadedById: string;
    durationMs: number;
    artistName: string;
    albumTitle: string | null;
  } | null> {
    const track = await prisma.track.findUnique({
      where: { id: trackId },
      select: {
        id: true,
        title: true,
        visibility: true,
        uploadedById: true,
        durationMs: true,
        artist: { select: { name: true } },
        album: { select: { title: true } },
      },
    });
    if (!track) {
      return null;
    }
    return {
      id: track.id,
      title: track.title,
      visibility: track.visibility,
      uploadedById: track.uploadedById,
      durationMs: track.durationMs,
      artistName: track.artist.name,
      albumTitle: track.album?.title ?? null,
    };
  }
}
