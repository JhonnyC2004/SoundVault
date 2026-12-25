import { describe, expect, it, vi } from "vitest";

import { ApiClient } from "./api-client";
import { HistoryService } from "./history-service";

const trackId = "00000000-0000-4000-8000-000000000001";

describe("HistoryService", () => {
  it("does not send history requests when the session is anonymous", async () => {
    const fetcher = vi.fn<typeof fetch>();
    const auth = {
      isAuthenticated: vi.fn(async () => false),
      markUnauthenticated: vi.fn(),
    };
    const service = new HistoryService(
      new ApiClient("https://api.example/api", fetcher),
      auth,
    );

    await expect(service.record(trackId)).resolves.toBe(false);

    expect(fetcher).not.toHaveBeenCalled();
  });

  it("invalidates an expired session and does not retry protected history calls", async () => {
    let authenticated = true;
    const auth = {
      isAuthenticated: vi.fn(async () => authenticated),
      markUnauthenticated: vi.fn(() => {
        authenticated = false;
      }),
    };
    const fetcher = vi.fn<typeof fetch>(async (input) => {
      if (String(input).endsWith("/auth/csrf")) {
        return new Response(JSON.stringify({ csrfToken: "test-token" }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      return new Response(JSON.stringify({
        error: {
          code: "UNAUTHENTICATED",
          message: "Sesión no válida.",
          requestId: "test-request",
        },
      }), {
        status: 401,
        headers: { "Content-Type": "application/json" },
      });
    });
    const service = new HistoryService(
      new ApiClient("https://api.example/api", fetcher),
      auth,
    );

    await expect(service.record(trackId)).resolves.toBe(false);
    await expect(service.record(trackId)).resolves.toBe(false);

    expect(auth.markUnauthenticated).toHaveBeenCalledTimes(1);
    expect(fetcher).toHaveBeenCalledTimes(2);
    expect(fetcher.mock.calls.filter(([input]) => (
      String(input).endsWith("/me/history")
    ))).toHaveLength(1);
  });
});
