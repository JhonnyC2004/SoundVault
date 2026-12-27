import { describe, expect, it } from "vitest";
import { z } from "zod";

import { ApiClient } from "./api-client";

describe("ApiClient", () => {
  it("invokes fetch with the browser global as its receiver", async () => {
    const fetcher: typeof fetch = function (
      this: unknown,
      input: RequestInfo | URL,
    ): Promise<Response> {
      expect(this).toBe(globalThis);
      expect(input).toBe("https://api.example/api/health");
      return Promise.resolve(new Response(
        JSON.stringify({ available: true }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ));
    };
    const client = new ApiClient("https://api.example/api", fetcher);

    await expect(client.getJson(
      "/health",
      z.object({ available: z.literal(true) }),
    )).resolves.toEqual({ available: true });
  });

  it("sends CSRF-protected void requests and accepts a 204 response", async () => {
    const calls: Array<{ input: RequestInfo | URL; init: RequestInit | undefined }> = [];
    const fetcher: typeof fetch = async (input, init) => {
      calls.push({ input, init });
      if (String(input).endsWith("/auth/csrf")) {
        return new Response(JSON.stringify({ csrfToken: "csrf-test-token" }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      return new Response(null, { status: 204 });
    };
    const client = new ApiClient("https://api.example/api", fetcher);

    await expect(client.putVoid("/me/favorites/track-id", {})).resolves.toBeUndefined();
    const request = calls[1];
    expect(request?.input).toBe("https://api.example/api/me/favorites/track-id");
    expect(request?.init?.method).toBe("PUT");
    expect(new Headers(request?.init?.headers).get("X-CSRF-Token"))
      .toBe("csrf-test-token");
    expect(request?.init?.credentials).toBe("include");
  });

  it("forwards AbortSignal to GET requests", async () => {
    const controller = new AbortController();
    let receivedSignal: AbortSignal | null | undefined;
    const fetcher: typeof fetch = async (_input, init) => {
      receivedSignal = init?.signal;
      return new Response(JSON.stringify({ available: true }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    };
    const client = new ApiClient("https://api.example/api", fetcher);

    await client.getJson("/health", z.object({ available: z.literal(true) }), controller.signal);
    expect(receivedSignal).toBe(controller.signal);
  });

  it("fetches a fresh CSRF token after clearCsrfToken()", async () => {
    let csrfCalls = 0;
    const sentTokens: Array<string | null> = [];
    const fetcher: typeof fetch = async (input, init) => {
      if (String(input).endsWith("/auth/csrf")) {
        csrfCalls += 1;
        return new Response(JSON.stringify({ csrfToken: `csrf-${csrfCalls}` }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      sentTokens.push(new Headers(init?.headers).get("X-CSRF-Token"));
      return new Response(null, { status: 204 });
    };
    const client = new ApiClient("https://api.example/api", fetcher);

    await client.putVoid("/me/favorites/track-1", {});
    client.clearCsrfToken();
    await client.putVoid("/me/favorites/track-2", {});

    expect(csrfCalls).toBe(2);
    expect(sentTokens).toEqual(["csrf-1", "csrf-2"]);
  });
});
