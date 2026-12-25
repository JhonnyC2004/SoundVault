import express from "express";
import request from "supertest";
import { describe, expect, it } from "vitest";

import { BackendEnvSchema } from "../config/env-schema.js";
import { errorHandler } from "../middleware/error-handler.js";
import { ExternalSearchService } from "../services/external-search-service.js";
import { createExternalSearchRoutes } from "./external-search-routes.js";

const configuration = BackendEnvSchema.parse({
  NODE_ENV: "test",
  DATABASE_URL: "postgresql://user:password@localhost:5432/soundvault",
  DATABASE_TEST_URL: "postgresql://user:password@localhost:5433/soundvault_test",
  JWT_SECRET: "a-valid-test-signing-secret-that-has-more-than-32-characters",
  CORS_ORIGIN: "http://localhost:5173",
});

function createTestApp() {
  const app = express();
  app.use(
    "/search",
    createExternalSearchRoutes(new ExternalSearchService({}), configuration),
  );
  app.use(errorHandler);
  return app;
}

describe("external search route", () => {
  it("returns provider setup states without requiring a database or session", async () => {
    const response = await request(createTestApp())
      .get("/search/external")
      .query({ q: "song", source: "all" });

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      items: [],
      providers: [
        { source: "youtube", status: "not_configured" },
        { source: "spotify", status: "not_configured" },
      ],
    });
  });

  it("validates the query before searching providers", async () => {
    const response = await request(createTestApp())
      .get("/search/external")
      .query({ q: "x", source: "youtube" });

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe("VALIDATION_ERROR");
  });
});
