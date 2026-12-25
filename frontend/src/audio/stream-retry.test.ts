import { describe, expect, it } from "vitest";

import {
  DEFAULT_STREAM_RETRY,
  computeRetryDelayMs,
  shouldRetryStream,
} from "./stream-retry";

describe("stream-retry", () => {
  it("scales backoff exponentially and caps at maxDelayMs", () => {
    expect(computeRetryDelayMs(1, DEFAULT_STREAM_RETRY)).toBe(600);
    expect(computeRetryDelayMs(2, DEFAULT_STREAM_RETRY)).toBe(1200);
    expect(computeRetryDelayMs(3, DEFAULT_STREAM_RETRY)).toBe(2400);
    expect(computeRetryDelayMs(5, DEFAULT_STREAM_RETRY)).toBe(5000);
  });

  it("only retries while online and below maxAttempts", () => {
    expect(shouldRetryStream(0, true, DEFAULT_STREAM_RETRY)).toBe(true);
    expect(shouldRetryStream(2, true, DEFAULT_STREAM_RETRY)).toBe(true);
    expect(shouldRetryStream(3, true, DEFAULT_STREAM_RETRY)).toBe(false);
    expect(shouldRetryStream(0, false, DEFAULT_STREAM_RETRY)).toBe(false);
  });
});
