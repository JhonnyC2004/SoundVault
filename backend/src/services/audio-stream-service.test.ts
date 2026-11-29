import { describe, expect, it, vi } from "vitest";

import type { AudioStorage } from "../storage/audio-storage.js";
import { AudioStreamService } from "./audio-stream-service.js";

describe("AudioStreamService", () => {
  it("checks track visibility before querying private storage", async () => {
    const findVisibleById = vi.fn(async () => null);
    const getMetadata = vi.fn(async () => null);
    const storage: Pick<AudioStorage, "getMetadata" | "read"> = {
      getMetadata,
      read: vi.fn(),
    };
    const service = new AudioStreamService(
      { findVisibleById },
      storage,
    );

    await expect(service.open(
      "00000000-0000-4000-8000-000000000001",
      "00000000-0000-4000-8000-000000000002",
      "bytes=0-10",
    )).rejects.toMatchObject({
      statusCode: 404,
      code: "NOT_FOUND",
    });
    expect(findVisibleById).toHaveBeenCalledOnce();
    expect(getMetadata).not.toHaveBeenCalled();
  });
});
