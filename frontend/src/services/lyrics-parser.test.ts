import { describe, expect, it } from "vitest";

import {
  computeWordProgress,
  findActiveLyricIndex,
  parseLyrics,
} from "./lyrics-parser";

describe("lyrics-parser", () => {
  it("parses LRC multi-timestamps, offsets and instrumental pauses", () => {
    const content = [
      "[offset:250]",
      "[00:08.00] Primera linea",
      "[00:10.50][00:25.00] Coro repetido",
    ].join("\n");

    const parsed = parseLyrics(content, "LRC");
    expect(parsed.synced).toBe(true);
    expect(parsed.syncMode).toBe("line");
    expect(parsed.headerOffsetMs).toBe(250);
    // Includes intro instrumental gap (>= 5s) before 8s
    expect(parsed.lines[0]?.isInstrumental).toBe(true);
    expect(parsed.lines.some((line) => line.text === "Coro repetido")).toBe(true);
  });

  it("parses enhanced word-level LRC tags and calculates sweep progress", () => {
    const content = "[00:01.00] <00:01.00> Luz <00:01.50> en <00:01.80> la <00:02.00> noche";
    const parsed = parseLyrics(content, "LRC");

    expect(parsed.syncMode).toBe("word");
    const firstWords = parsed.lines[0]?.words;
    expect(firstWords).toHaveLength(4);
    expect(firstWords?.[0]?.text).toBe("Luz");
    expect(computeWordProgress(firstWords![0]!, 1250)).toBeCloseTo(0.5, 2);
    expect(computeWordProgress(firstWords![0]!, 900)).toBe(0);
    expect(computeWordProgress(firstWords![0]!, 2000)).toBe(1);
  });

  it("finds active lyric index cleanly with offset adjustment", () => {
    const parsed = parseLyrics(
      "[00:01.00] Uno\n[00:04.00] Dos\n[00:07.00] Tres",
      "LRC",
    );
    expect(findActiveLyricIndex(parsed.lines, 500)).toBe(-1);
    expect(findActiveLyricIndex(parsed.lines, 1500)).toBe(0);
    expect(findActiveLyricIndex(parsed.lines, 3900, 200)).toBe(1);
    expect(findActiveLyricIndex(parsed.lines, 9000)).toBe(2);
  });

  it("parses plain lyrics cleanly when format is PLAIN", () => {
    const parsed = parseLyrics("Verso uno\n\nVerso dos", "PLAIN");
    expect(parsed.synced).toBe(false);
    expect(parsed.syncMode).toBe("none");
    expect(parsed.lines.map((line) => line.text)).toEqual(["Verso uno", "Verso dos"]);
  });
});
