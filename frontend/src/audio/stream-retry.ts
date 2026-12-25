export interface StreamRetryOptions {
  maxAttempts: number;
  baseDelayMs: number;
  maxDelayMs: number;
}

export const DEFAULT_STREAM_RETRY: StreamRetryOptions = {
  maxAttempts: 3,
  baseDelayMs: 600,
  maxDelayMs: 5000,
};

/**
 * Computes exponential backoff delay for retrying a dropped audio stream.
 * `attempt` is 1-indexed (first retry = 1).
 */
export function computeRetryDelayMs(
  attempt: number,
  options: StreamRetryOptions = DEFAULT_STREAM_RETRY,
): number {
  if (!Number.isInteger(attempt) || attempt < 1) {
    return options.baseDelayMs;
  }
  const scaled = options.baseDelayMs * Math.pow(2, attempt - 1);
  return Math.min(options.maxDelayMs, scaled);
}

export function shouldRetryStream(
  attempt: number,
  isOnline: boolean,
  options: StreamRetryOptions = DEFAULT_STREAM_RETRY,
): boolean {
  return isOnline && attempt >= 0 && attempt < options.maxAttempts;
}
