import type { SearchPage, SearchType } from "../schemas/search";

export type SearchExecutor = (
  query: string,
  type: SearchType,
  signal: AbortSignal,
) => Promise<SearchPage>;

export class DebouncedSearch {
  private timer: ReturnType<typeof setTimeout> | null = null;
  private controller: AbortController | null = null;
  private requestId = 0;

  constructor(
    private readonly execute: SearchExecutor,
    private readonly onResults: (page: SearchPage) => void,
    private readonly onError: (error: unknown) => void,
    private readonly onLoading: (loading: boolean) => void,
    private readonly delayMs = 300,
  ) {}

  search(query: string, type: SearchType): void {
    this.cancel();
    const requestId = ++this.requestId;
    this.timer = setTimeout(() => {
      this.timer = null;
      const controller = new AbortController();
      this.controller = controller;
      this.onLoading(true);
      void this.execute(query, type, controller.signal).then((page) => {
        if (requestId === this.requestId && !controller.signal.aborted) {
          this.onResults(page);
        }
      }).catch((error: unknown) => {
        if (requestId === this.requestId && !controller.signal.aborted) {
          this.onError(error);
        }
      }).finally(() => {
        if (requestId === this.requestId) {
          this.controller = null;
          this.onLoading(false);
        }
      });
    }, this.delayMs);
  }

  cancel(): void {
    this.requestId += 1;
    if (this.timer !== null) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    this.controller?.abort();
    this.controller = null;
    this.onLoading(false);
  }
}
