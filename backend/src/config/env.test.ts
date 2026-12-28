import { describe, expect, it } from "vitest";

import { BackendEnvSchema } from "./env-schema.js";

const validEnvironment = {
  DATABASE_URL: "postgresql://user:password@localhost:5432/soundvault",
  JWT_SECRET: "a-local-test-secret-with-at-least-32-characters",
  CORS_ORIGIN: "http://localhost:5173",
};

describe("backend environment configuration", () => {
  it("applies safe defaults to a valid configuration", () => {
    expect(BackendEnvSchema.parse(validEnvironment)).toMatchObject({
      NODE_ENV: "development",
      PORT: 3000,
      RATE_LIMIT_EXTERNAL_SEARCH_MAX: 30,
    });
  });

  it("accepts comma-separated web and Capacitor origins", () => {
    const parsed = BackendEnvSchema.safeParse({
      ...validEnvironment,
      CORS_ORIGIN: "http://localhost:5173,https://localhost,capacitor://localhost",
    });
    expect(parsed.success).toBe(true);
    expect(
      BackendEnvSchema.safeParse({
        ...validEnvironment,
        CORS_ORIGIN: "not-a-url",
      }).success,
    ).toBe(false);
  });

  it("rejects invalid ports and short signing secrets", () => {
    expect(
      BackendEnvSchema.safeParse({
        ...validEnvironment,
        PORT: "70000",
        JWT_SECRET: "short",
      }).success,
    ).toBe(false);
  });
});
