import { describe, expect, it } from "vitest";

import {
  fisherYates,
  shuffleWithoutImmediateRepeat,
} from "./shuffle";

describe("Fisher–Yates shuffle", () => {
  it("keeps every entry once and avoids starting with the previous track", () => {
    const entries = [
      { entryId: "a1", trackId: "a" },
      { entryId: "b", trackId: "b" },
      { entryId: "a2", trackId: "a" },
      { entryId: "c", trackId: "c" },
    ];

    const shuffled = shuffleWithoutImmediateRepeat(
      entries,
      "a",
      () => 0,
    );

    expect(shuffled.map(({ entryId }) => entryId).sort()).toEqual(
      ["a1", "a2", "b", "c"],
    );
    expect(shuffled[0].trackId).not.toBe("a");
  });

  it("supports empty and single-entry queues and rejects invalid random values", () => {
    expect(fisherYates([])).toEqual([]);
    expect(shuffleWithoutImmediateRepeat(
      [{ entryId: "only", trackId: "track" }],
      "track",
    )).toEqual([{ entryId: "only", trackId: "track" }]);
    expect(() => fisherYates([1, 2], () => 1)).toThrow(RangeError);
  });
});
