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
});
