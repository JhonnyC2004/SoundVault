import { describe, expect, it, vi } from "vitest";

import { persistPlaylistOrder } from "./playlist-order";

const tracks = [
  { id: "track-a" },
  { id: "track-b" },
  { id: "track-c" },
];

describe("persistPlaylistOrder", () => {
  it("persists the complete reordered ID list", async () => {
    const persist = vi.fn().mockResolvedValue(undefined);

    const result = await persistPlaylistOrder(
      tracks,
      2,
      0,
      (track) => track.id,
      persist,
    );

    expect(result).toEqual({
      ok: true,
      items: [tracks[2], tracks[0], tracks[1]],
    });
    expect(persist).toHaveBeenCalledWith(["track-c", "track-a", "track-b"]);
  });

  it("returns the last confirmed order when persistence fails", async () => {
    const failure = new Error("Order request failed.");
    const persist = vi.fn().mockRejectedValue(failure);

    const result = await persistPlaylistOrder(
      tracks,
      0,
      2,
      (track) => track.id,
      persist,
    );

    expect(result).toEqual({ ok: false, items: tracks, error: failure });
    expect(tracks.map(({ id }) => id)).toEqual(["track-a", "track-b", "track-c"]);
  });
});
