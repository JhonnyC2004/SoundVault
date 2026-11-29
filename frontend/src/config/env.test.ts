import { describe, expect, it } from "vitest";

import { FrontendEnvSchema } from "./env-schema";

describe("frontend environment configuration", () => {
  it("accepts a valid API base URL", () => {
    expect(
      FrontendEnvSchema.parse({
        VITE_API_BASE_URL: "http://localhost:3000/api",
      }),
    ).toEqual({ VITE_API_BASE_URL: "http://localhost:3000/api" });
  });

  it("rejects a malformed API base URL", () => {
    expect(
      FrontendEnvSchema.safeParse({ VITE_API_BASE_URL: "not-a-url" }).success,
    ).toBe(false);
  });
});
