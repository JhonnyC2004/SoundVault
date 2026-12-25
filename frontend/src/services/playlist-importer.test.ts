import { describe, expect, it } from "vitest";

import type { PublicTrack } from "../schemas/track";
import {
  matchImportedTracks,
  normalizeTrackText,
  parsePlaylistImportText,
} from "./playlist-importer";

const CATALOG: PublicTrack[] = [
  {
    id: "00000000-0000-4000-8000-000000000010",
    title: "Luz de Madrugada",
    durationMs: 200_000,
    mimeType: "audio/wav",
    sizeBytes: 1000,
    checksum: "abc",
    coverUrl: null,
    version: 1,
    licenseName: "CC0",
    sourceAttribution: null,
    createdAt: "2026-12-25T12:00:00.000Z",
    artist: { id: "00000000-0000-4000-8000-000000000001", name: "Sol Nocturno" },
    album: { id: "00000000-0000-4000-8000-000000000002", title: "Horizonte" },
  },
];

describe("playlist-importer", () => {
  it("normalizes accents and parenthetical tags", () => {
    expect(normalizeTrackText("Canción Nueva (Remastered 2026)!")).toBe("cancion nueva");
  });

  it("parses CSV, JSON, and plain lines accurately", () => {
    const csv = "Track Name,Artist Name(s),Album Name,Duration (ms)\n\"Luz de Madrugada\",\"Sol Nocturno\",\"Horizonte\",200000";
    expect(parsePlaylistImportText(csv)).toEqual([
      {
        title: "Luz de Madrugada",
        artist: "Sol Nocturno",
        album: "Horizonte",
        durationMs: 200000,
      },
    ]);

    const json = JSON.stringify([{ title: "Aurora", artist: "Vega" }]);
    expect(parsePlaylistImportText(json)).toEqual([{ title: "Aurora", artist: "Vega" }]);

    expect(parsePlaylistImportText("Sol Nocturno - Luz de Madrugada")).toEqual([
      { artist: "Sol Nocturno", title: "Luz de Madrugada" },
    ]);
  });

  it("matches authorized catalog tracks and flags missing ones", () => {
    const results = matchImportedTracks(
      [
        { title: "Luz de Madrugada (Live)", artist: "Sol Nocturno", durationMs: 201_000 },
        { title: "Inexistente Total", artist: "Desconocido" },
      ],
      CATALOG,
    );
    expect(results[0]?.matchedTrack?.id).toBe(CATALOG[0]!.id);
    expect(results[1]?.matchedTrack).toBeNull();
  });
});
