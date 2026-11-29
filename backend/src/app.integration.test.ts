import { createHash, randomUUID } from "node:crypto";
import type { Express } from "express";
import request, { type Response as SupertestResponse } from "supertest";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { z } from "zod";

import { createApp } from "./app.js";
import { env } from "./config/env.js";
import { prisma } from "./db/prisma.js";
import { CSRF_COOKIE_NAME } from "./middleware/csrf.js";
import { SESSION_COOKIE_NAME } from "./middleware/authentication.js";
import { seedDemoCatalog } from "./services/demo-catalog-seeder.js";
import { SessionTokenService } from "./services/session-token-service.js";
import { LocalAudioStorage } from "./storage/local-audio-storage.js";
const testRunId = randomUUID();
const emailPrefix = `auth-test-${testRunId}`;
const app = createApp({
  ...env,
  RATE_LIMIT_CSRF_MAX: 1000,
  RATE_LIMIT_REGISTER_MAX: 1000,
  RATE_LIMIT_LOGIN_MAX: 1000,
});
const limitedApp = createApp({
  ...env,
  RATE_LIMIT_LOGIN_MAX: 1,
});
const csrfResponseSchema = z.object({
  csrfToken: z.string().min(1),
});
const registrationResponseSchema = z.object({
  user: z.object({
    id: z.string().uuid(),
    email: z.string(),
    displayName: z.string(),
  }).strict(),
}).strict();
let databaseReady = false;

interface CsrfCredentials {
  token: string;
  cookie: string;
  cookieHeader: string;
}

interface RegisteredUser {
  id: string;
  email: string;
  sessionCookie: string;
}

function cookieFromResponse(response: SupertestResponse, name: string): string {
  const cookies = getSetCookies(response);
  const cookie = cookies.find((value) => value?.startsWith(`${name}=`));
  if (!cookie) {
    throw new Error(`Expected ${name} cookie was not set.`);
  }
  return cookie.split(";")[0];
}

function getSetCookies(response: SupertestResponse): string[] {
  const header: unknown = response.headers["set-cookie"];
  if (Array.isArray(header)) {
    return header.filter((value): value is string => typeof value === "string");
  }
  if (typeof header === "string") {
    return header.split(/,(?=\s*[^;=]+=)/);
  }
  return [];
}

async function getCsrfCredentials(targetApp: Express): Promise<CsrfCredentials> {
  const response = await request(targetApp)
    .get("/api/auth/csrf")
    .set("Origin", env.CORS_ORIGIN);
  const body = csrfResponseSchema.parse(response.body);
  return {
    token: body.csrfToken,
    cookie: cookieFromResponse(response, CSRF_COOKIE_NAME),
    cookieHeader: getSetCookies(response)
      .find((cookie) => cookie.startsWith(`${CSRF_COOKIE_NAME}=`)) ?? "",
  };
}

async function registerUser(
  email: string,
  password = "correct-horse-battery-42",
): Promise<RegisteredUser> {
  const csrf = await getCsrfCredentials(app);
  const response = await request(app)
    .post("/api/auth/register")
    .set("Origin", env.CORS_ORIGIN)
    .set("Cookie", csrf.cookie)
    .set("X-CSRF-Token", csrf.token)
    .send({
      email,
      password,
      displayName: "  Test Listener  ",
    });

  const body = registrationResponseSchema.parse(response.body);
  return {
    id: body.user.id,
    email: body.user.email,
    sessionCookie: cookieFromResponse(response, SESSION_COOKIE_NAME),
  };
}

beforeAll(async () => {
  await prisma.$connect();
  databaseReady = true;
  const storage = new LocalAudioStorage(env.AUDIO_STORAGE_DIR);
  await seedDemoCatalog(prisma, storage);
  await seedDemoCatalog(prisma, storage);
});

afterAll(async () => {
  if (databaseReady) {
    await prisma.track.deleteMany({
      where: { storageKey: { startsWith: `test/${testRunId}/` } },
    });
    await prisma.user.deleteMany({
      where: { email: { startsWith: emailPrefix } },
    });
  }
  vi.restoreAllMocks();
  await prisma.$disconnect();
});

describe("authentication API", () => {
  it("registers an Argon2id user and only returns public fields", async () => {
    const password = "correct-horse-battery-42";
    const email = `${emailPrefix}-register@example.test`;
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const csrf = await getCsrfCredentials(app);
    const response = await request(app)
      .post("/api/auth/register")
      .set("Origin", env.CORS_ORIGIN)
      .set("Cookie", csrf.cookie)
      .set("X-CSRF-Token", csrf.token)
      .send({ email, password, displayName: "  Test Listener  " });

    expect(response.status).toBe(201);
    expect(response.body.user).toMatchObject({
      email,
      displayName: "Test Listener",
    });
    expect(Object.keys(response.body.user).sort()).toEqual([
      "displayName",
      "email",
      "id",
    ]);

    const sessionCookie = cookieFromResponse(response, SESSION_COOKIE_NAME);
    const csrfSetCookie = csrf.cookieHeader;
    const sessionSetCookie = getSetCookies(response)
      .find((cookie) => cookie.startsWith(`${SESSION_COOKIE_NAME}=`));
    expect(sessionSetCookie).toContain("HttpOnly");
    expect(sessionSetCookie).toContain("Path=/api");
    expect(sessionSetCookie).toContain("SameSite=Lax");
    expect(csrfSetCookie).not.toContain("HttpOnly");
    expect(csrfSetCookie).toContain("Path=/api");

    const storedUser = await prisma.user.findUniqueOrThrow({
      where: { email },
      select: { passwordHash: true },
    });
    expect(storedUser.passwordHash).toMatch(/^\$argon2id\$/);
    expect(storedUser.passwordHash).not.toBe(password);
    expect(JSON.stringify(response.body)).not.toContain("passwordHash");
    expect(JSON.stringify(consoleError.mock.calls)).not.toContain(storedUser.passwordHash);
    consoleError.mockRestore();

    const me = await request(app)
      .get("/api/auth/me")
      .set("Origin", env.CORS_ORIGIN)
      .set("Cookie", sessionCookie);
    expect(me.status).toBe(200);
    expect(me.body).toEqual({
      user: {
        id: response.body.user.id,
        email,
        displayName: "Test Listener",
      },
    });
  });

  it("validates credentials and returns the same generic login error", async () => {
    const password = "correct-horse-battery-42";
    const user = await registerUser(`${emailPrefix}-login@example.test`, password);
    const csrf = await getCsrfCredentials(app);
    const login = async (email: string, passwordInput: string) => request(app)
      .post("/api/auth/login")
      .set("Origin", env.CORS_ORIGIN)
      .set("Cookie", csrf.cookie)
      .set("X-CSRF-Token", csrf.token)
      .send({ email, password: passwordInput });

    const validLogin = await login(user.email, password);
    expect(validLogin.status).toBe(200);
    expect(validLogin.body.user).toEqual({
      id: user.id,
      email: user.email,
      displayName: "Test Listener",
    });

    const wrongPassword = await login(user.email, "incorrect-password-123");
    const unknownEmail = await login(`${emailPrefix}-missing@example.test`, password);
    expect(wrongPassword.status).toBe(401);
    expect(unknownEmail.status).toBe(401);
    expect(wrongPassword.body.error.code).toBe("INVALID_CREDENTIALS");
    expect(unknownEmail.body.error).toMatchObject({
      code: wrongPassword.body.error.code,
      message: wrongPassword.body.error.message,
    });
    expect(JSON.stringify(wrongPassword.body)).not.toContain("passwordHash");
    expect(JSON.stringify(unknownEmail.body)).not.toContain("passwordHash");
  });

  it("rejects invalid registration payloads and CSRF requests", async () => {
    const csrf = await getCsrfCredentials(app);
    const invalidPayload = await request(app)
      .post("/api/auth/register")
      .set("Origin", env.CORS_ORIGIN)
      .set("Cookie", csrf.cookie)
      .set("X-CSRF-Token", csrf.token)
      .send({
        email: "not-an-email",
        password: "short",
        displayName: "",
        passwordHash: "must-not-be-accepted",
      });
    expect(invalidPayload.status).toBe(400);
    expect(invalidPayload.body.error).toMatchObject({
      code: "VALIDATION_ERROR",
      requestId: expect.any(String),
    });

    const missingCsrf = await request(app)
      .post("/api/auth/logout")
      .set("Origin", env.CORS_ORIGIN);
    expect(missingCsrf.status).toBe(403);
    expect(missingCsrf.body.error.code).toBe("CSRF_INVALID");
  });

  it("rejects expired sessions and clears cookies on logout", async () => {
    const user = await registerUser(`${emailPrefix}-logout@example.test`);
    const tokenService = new SessionTokenService({
      secret: env.JWT_SECRET,
      issuer: env.JWT_ISSUER,
      audience: env.JWT_AUDIENCE,
      ttlSeconds: env.SESSION_TTL_SECONDS,
    });
    const expiredToken = await tokenService.issue(
      user.id,
      new Date(Date.now() - (env.SESSION_TTL_SECONDS + 5) * 1000),
    );
    const expiredSession = await request(app)
      .get("/api/auth/me")
      .set("Cookie", `${SESSION_COOKIE_NAME}=${expiredToken}`);
    expect(expiredSession.status).toBe(401);

    const csrf = await getCsrfCredentials(app);
    const logout = await request(app)
      .post("/api/auth/logout")
      .set("Origin", env.CORS_ORIGIN)
      .set("Cookie", `${user.sessionCookie}; ${csrf.cookie}`)
      .set("X-CSRF-Token", csrf.token);
    expect(logout.status).toBe(204);
    const clearedCookies = getSetCookies(logout).join("; ");
    expect(clearedCookies).toContain(`${SESSION_COOKIE_NAME}=;`);
    expect(clearedCookies).toContain(`${CSRF_COOKIE_NAME}=;`);
  });

  it("applies configurable login limits and returns Retry-After", async () => {
    const csrf = await getCsrfCredentials(limitedApp);
    const sendLogin = () => request(limitedApp)
      .post("/api/auth/login")
      .set("Origin", env.CORS_ORIGIN)
      .set("Cookie", csrf.cookie)
      .set("X-CSRF-Token", csrf.token)
      .send({
        email: `${emailPrefix}-rate@example.test`,
        password: "correct-horse-battery-42",
      });

    expect((await sendLogin()).status).toBe(401);
    const limited = await sendLogin();
    expect(limited.status).toBe(429);
    expect(limited.headers["retry-after"]).toBeDefined();
    expect(limited.body.error.code).toBe("RATE_LIMITED");
  });

  it("limits CSRF and registration endpoints independently", async () => {
    const csrfLimitedApp = createApp({
      ...env,
      RATE_LIMIT_CSRF_MAX: 1,
    });
    expect((await request(csrfLimitedApp)
      .get("/api/auth/csrf")
      .set("Origin", env.CORS_ORIGIN)).status).toBe(200);
    const csrfLimited = await request(csrfLimitedApp)
      .get("/api/auth/csrf")
      .set("Origin", env.CORS_ORIGIN);
    expect(csrfLimited.status).toBe(429);
    expect(csrfLimited.headers["retry-after"]).toBeDefined();

    const registerLimitedApp = createApp({
      ...env,
      RATE_LIMIT_REGISTER_MAX: 1,
    });
    const csrf = await getCsrfCredentials(registerLimitedApp);
    const register = () => request(registerLimitedApp)
      .post("/api/auth/register")
      .set("Origin", env.CORS_ORIGIN)
      .set("Cookie", csrf.cookie)
      .set("X-CSRF-Token", csrf.token)
      .send({
        email: "not-an-email",
        password: "short",
        displayName: "Invalid",
      });

    expect((await register()).status).toBe(400);
    const registerLimited = await register();
    expect(registerLimited.status).toBe(429);
    expect(registerLimited.headers["retry-after"]).toBeDefined();
  });

  it("restricts origins and marks production cookies Secure", async () => {
    const forbiddenOrigin = await request(app)
      .get("/api/auth/csrf")
      .set("Origin", "https://not-allowed.example");
    expect(forbiddenOrigin.status).toBe(403);
    expect(forbiddenOrigin.body.error.code).toBe("ORIGIN_NOT_ALLOWED");

    const productionApp = createApp({
      ...env,
      NODE_ENV: "production",
    });
    const csrf = await getCsrfCredentials(productionApp);
    expect(csrf.cookieHeader).toContain("Secure");
    const response = await request(productionApp)
      .post("/api/auth/register")
      .set("Origin", env.CORS_ORIGIN)
      .set("Cookie", csrf.cookie)
      .set("X-CSRF-Token", csrf.token)
      .send({
        email: `${emailPrefix}-secure-cookie@example.test`,
        password: "correct-horse-battery-42",
        displayName: "Secure Cookie",
      });
    expect(response.status).toBe(201);
    expect(getSetCookies(response)
      .find((cookie) => cookie.startsWith(`${SESSION_COOKIE_NAME}=`)))
      .toContain("Secure");
  });
});

describe("public track catalog", () => {
  it("seeds ten public WAV tracks reproducibly and paginates without leaking keys", async () => {
    const demoTracks = await prisma.track.findMany({
      where: { storageKey: { startsWith: "demo/track-" } },
      select: {
        id: true,
        storageKey: true,
        artistId: true,
        albumId: true,
        checksum: true,
        sizeBytes: true,
        durationMs: true,
        visibility: true,
        licenseName: true,
        sourceAttribution: true,
      },
    });
    expect(demoTracks).toHaveLength(10);
    expect(new Set(demoTracks.map((track) => track.storageKey)).size).toBe(10);
    expect(new Set(demoTracks.map((track) => track.artistId)).size).toBe(3);
    expect(new Set(demoTracks.map((track) => track.albumId)).size).toBe(3);
    expect(demoTracks.every((track) => (
      track.visibility === "PUBLIC"
      && track.licenseName === "CC0-1.0"
      && track.sourceAttribution
      && track.durationMs === 1000
      && track.sizeBytes > 0
      && /^[a-f0-9]{64}$/.test(track.checksum)
    ))).toBe(true);

    const firstSeededTrack = await prisma.track.findUniqueOrThrow({
      where: { storageKey: "demo/track-01.wav" },
      select: { checksum: true, sizeBytes: true },
    });
    const storage = new LocalAudioStorage(env.AUDIO_STORAGE_DIR);
    const audioStream = await storage.read("demo/track-01.wav");
    const audioChunks: Buffer[] = [];
    for await (const chunk of audioStream) {
      audioChunks.push(Buffer.from(chunk));
    }
    const audioBytes = Buffer.concat(audioChunks);
    expect(audioBytes.toString("ascii", 0, 4)).toBe("RIFF");
    expect(audioBytes.toString("ascii", 8, 12)).toBe("WAVE");
    expect(audioBytes.toString("ascii", 36, 40)).toBe("data");
    expect(audioBytes.readUInt32LE(40)).toBe(audioBytes.byteLength - 44);
    expect(BigInt(audioBytes.byteLength)).toBe(firstSeededTrack.sizeBytes);
    expect(createHash("sha256").update(audioBytes).digest("hex"))
      .toBe(firstSeededTrack.checksum);

    const allItems: string[] = [];
    let cursor: string | null = null;
    do {
      const pageResponse: SupertestResponse = await request(app)
        .get("/api/tracks")
        .query({ limit: 4, ...(cursor ? { cursor } : {}) })
        .set("Origin", env.CORS_ORIGIN);
      expect(pageResponse.status).toBe(200);
      expect(pageResponse.body.items.length).toBeLessThanOrEqual(4);
      expect(JSON.stringify(pageResponse.body)).not.toContain("storageKey");
      expect(JSON.stringify(pageResponse.body)).not.toContain("backend");
      allItems.push(...pageResponse.body.items.map((track: { id: string }) => track.id));
      cursor = z.string().nullable().parse(pageResponse.body.nextCursor);
    } while (cursor);

    expect(allItems).toHaveLength(10);
    expect(new Set(allItems).size).toBe(10);
  });

  it("hides private tracks from visitors and other users", async () => {
    const owner = await registerUser(`${emailPrefix}-private-owner@example.test`);
    const other = await registerUser(`${emailPrefix}-private-other@example.test`);
    const artist = await prisma.artist.findFirstOrThrow();
    const album = await prisma.album.findFirstOrThrow({
      where: { artistId: artist.id },
    });
    const privateTrack = await prisma.track.create({
      data: {
        title: "Private test entry",
        artistId: artist.id,
        albumId: album.id,
        uploadedById: owner.id,
        visibility: "PRIVATE",
        durationMs: 1000,
        mimeType: "audio/wav",
        sizeBytes: 44n,
        licenseName: "User-authorized",
        storageKey: `test/${testRunId}/private-track`,
        checksum: "0".repeat(64),
      },
      select: { id: true },
    });

    const visitorResponse = await request(app)
      .get("/api/tracks?limit=100")
      .set("Origin", env.CORS_ORIGIN);
    const otherResponse = await request(app)
      .get("/api/tracks?limit=100")
      .set("Origin", env.CORS_ORIGIN)
      .set("Cookie", other.sessionCookie);
    const ownerResponse = await request(app)
      .get("/api/tracks?limit=100")
      .set("Origin", env.CORS_ORIGIN)
      .set("Cookie", owner.sessionCookie);

    expect(visitorResponse.body.items.some((track: { id: string }) => track.id === privateTrack.id))
      .toBe(false);
    expect(otherResponse.body.items.some((track: { id: string }) => track.id === privateTrack.id))
      .toBe(false);
    expect(ownerResponse.body.items.some((track: { id: string }) => track.id === privateTrack.id))
      .toBe(true);
  });

  it("rejects invalid pagination and private session cookies", async () => {
    const invalidLimit = await request(app)
      .get("/api/tracks?limit=101")
      .set("Origin", env.CORS_ORIGIN);
    expect(invalidLimit.status).toBe(400);
    expect(invalidLimit.body.error.code).toBe("VALIDATION_ERROR");

    const invalidCursor = await request(app)
      .get("/api/tracks?cursor=not-a-cursor")
      .set("Origin", env.CORS_ORIGIN);
    expect(invalidCursor.status).toBe(400);

    const invalidSession = await request(app)
      .get("/api/tracks")
      .set("Cookie", `${SESSION_COOKIE_NAME}=not-a-jwt`)
      .set("Origin", env.CORS_ORIGIN);
    expect(invalidSession.status).toBe(401);
  });
});
