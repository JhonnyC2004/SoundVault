import { randomUUID } from "node:crypto";
import type { Express } from "express";
import request, { type Response as SupertestResponse } from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { z } from "zod";

import { createApp } from "./app.js";
import { env } from "./config/env.js";
import { prisma } from "./db/prisma.js";
import { CSRF_COOKIE_NAME } from "./middleware/csrf.js";
import { SESSION_COOKIE_NAME } from "./middleware/authentication.js";
import { seedDemoCatalog } from "./services/demo-catalog-seeder.js";
import { LocalAudioStorage } from "./storage/local-audio-storage.js";

const runId = randomUUID();
const emailPrefix = `playlist-test-${runId}`;
const app = createApp({
  ...env,
  RATE_LIMIT_CSRF_MAX: 1000,
  RATE_LIMIT_REGISTER_MAX: 1000,
});
const csrfResponseSchema = z.object({ csrfToken: z.string().min(1) }).strict();
const playlistSchema = z.object({
  id: z.string().uuid(),
  ownerId: z.string().uuid(),
  name: z.string(),
  description: z.string().nullable(),
  visibility: z.enum(["PRIVATE", "PUBLIC"]),
  role: z.enum(["OWNER", "EDITOR", "VIEWER", "PUBLIC"]),
}).passthrough();

interface Session {
  id: string;
  email: string;
  cookie: string;
}

interface Csrf {
  token: string;
  cookie: string;
}

const sessions: Session[] = [];
let ready = false;
let demoTrackIds: string[] = [];
let privateTrackId: string | undefined;

function responseCookies(response: SupertestResponse): string[] {
  const header: unknown = response.headers["set-cookie"];
  if (Array.isArray(header)) {
    return header.filter((value): value is string => typeof value === "string");
  }
  return typeof header === "string"
    ? header.split(/,(?=\s*[^;=]+=)/)
    : [];
}

async function getCsrf(target: Express = app): Promise<Csrf> {
  const response = await request(target)
    .get("/api/auth/csrf")
    .set("Origin", env.CORS_ORIGIN);
  const { csrfToken } = csrfResponseSchema.parse(response.body);
  const cookie = responseCookies(response)
    .find((value) => value.startsWith(`${CSRF_COOKIE_NAME}=`));
  if (!cookie) {
    throw new Error("CSRF cookie was not set.");
  }
  return { token: csrfToken, cookie: cookie.split(";")[0] };
}

async function register(email: string): Promise<Session> {
  const csrf = await getCsrf();
  const response = await request(app)
    .post("/api/auth/register")
    .set("Origin", env.CORS_ORIGIN)
    .set("Cookie", csrf.cookie)
    .set("X-CSRF-Token", csrf.token)
    .send({
      email,
      password: "correct-horse-battery-42",
      displayName: "Playlist Test",
    })
    .expect(201);
  const id = z.string().uuid().parse(response.body.user.id);
  const sessionCookie = responseCookies(response)
    .find((value) => value.startsWith(`${SESSION_COOKIE_NAME}=`));
  if (!sessionCookie) {
    throw new Error("Session cookie was not set.");
  }
  const session = { id, email, cookie: sessionCookie.split(";")[0] };
  sessions.push(session);
  return session;
}

function get(path: string, session?: Session) {
  const call = request(app).get(path).set("Origin", env.CORS_ORIGIN);
  return session ? call.set("Cookie", session.cookie) : call;
}

async function mutate(
  method: "post" | "put" | "patch" | "delete",
  path: string,
  session: Session,
  body?: Record<string, unknown>,
): Promise<SupertestResponse> {
  const csrf = await getCsrf();
  const call = method === "post"
    ? request(app).post(path)
    : method === "put"
      ? request(app).put(path)
      : method === "patch"
        ? request(app).patch(path)
        : request(app).delete(path);
  const authenticatedCall = call
    .set("Origin", env.CORS_ORIGIN)
    .set("Cookie", `${session.cookie}; ${csrf.cookie}`)
    .set("X-CSRF-Token", csrf.token);
  return body === undefined
    ? authenticatedCall
    : authenticatedCall.send(body);
}

async function expectMutation(
  method: "post" | "put" | "patch" | "delete",
  path: string,
  session: Session,
  status: number,
  body?: Record<string, unknown>,
): Promise<SupertestResponse> {
  const response = await mutate(method, path, session, body);
  expect(response.status).toBe(status);
  return response;
}

async function createPlaylist(
  session: Session,
  name = `Playlist ${runId}`,
) {
  const response = await expectMutation("post", "/api/playlists", session, 201, { name });
  return playlistSchema.parse(response.body);
}

beforeAll(async () => {
  await prisma.$connect();
  ready = true;
  await seedDemoCatalog(prisma, new LocalAudioStorage(env.AUDIO_STORAGE_DIR));
  demoTrackIds = (await prisma.track.findMany({
    where: { visibility: "PUBLIC" },
    orderBy: { id: "asc" },
    take: 3,
    select: { id: true },
  })).map(({ id }) => id);
  if (demoTrackIds.length !== 3) {
    throw new Error("Three public demo tracks are required for playlist tests.");
  }
  const owner = await register(`${emailPrefix}-owner@example.test`);
  await register(`${emailPrefix}-editor@example.test`);
  await register(`${emailPrefix}-viewer@example.test`);
  await register(`${emailPrefix}-outsider@example.test`);
  const demoTrack = await prisma.track.findUniqueOrThrow({
    where: { id: demoTrackIds[0] },
    select: { artistId: true, albumId: true },
  });
  const privateTrack = await prisma.track.create({
    data: {
      title: "Owner private test track",
      artistId: demoTrack.artistId,
      albumId: demoTrack.albumId,
      uploadedById: owner.id,
      visibility: "PRIVATE",
      durationMs: 1000,
      mimeType: "audio/wav",
      sizeBytes: BigInt(100),
      licenseName: "User-authorized",
      storageKey: `test/playlists/${runId}/private.wav`,
      checksum: "b".repeat(64),
    },
    select: { id: true },
  });
  privateTrackId = privateTrack.id;
});

afterAll(async () => {
  if (ready) {
    const userIds = sessions.map(({ id }) => id);
    await prisma.playlist.deleteMany({
      where: { ownerId: { in: userIds } },
    });
    await prisma.playlistMember.deleteMany({
      where: { userId: { in: userIds } },
    });
    if (privateTrackId) {
      await prisma.track.deleteMany({ where: { id: privateTrackId } });
    }
    await prisma.user.deleteMany({ where: { id: { in: userIds } } });
    await prisma.$disconnect();
  }
});

describe("playlist routes and permissions", () => {
  it("allows CORS preflight for playlist mutation methods", async () => {
    const response = await request(app)
      .options("/api/playlists/00000000-0000-4000-8000-000000000001/order")
      .set("Origin", env.CORS_ORIGIN)
      .set("Access-Control-Request-Method", "PUT")
      .set("Access-Control-Request-Headers", "content-type,x-csrf-token");

    expect(response.status).toBe(204);
    expect(response.headers["access-control-allow-methods"]).toContain("PUT");
    expect(response.headers["access-control-allow-headers"])
      .toContain("X-CSRF-Token");
  });

  it("keeps new playlists private and enforces owner, editor, and viewer roles", async () => {
    const owner = sessions[0];
    const editor = sessions[1];
    const viewer = sessions[2];
    const outsider = sessions[3];
    if (!owner || !editor || !viewer || !outsider) {
      throw new Error("User fixtures were not initialized.");
    }
    const playlist = await createPlaylist(owner);
    expect(playlist).toMatchObject({ visibility: "PRIVATE", role: "OWNER" });

    await get(`/api/playlists/${playlist.id}`, outsider).expect(404);
    const outsiderList = await get("/api/playlists", outsider).expect(200);
    expect(outsiderList.body.items.some(
      (item: { id: string }) => item.id === playlist.id,
    )).toBe(false);

    await expectMutation(
      "put",
      `/api/playlists/${playlist.id}/members/${editor.id}`,
      owner,
      204,
      { role: "EDITOR" },
    );
    await expectMutation(
      "put",
      `/api/playlists/${playlist.id}/members/${viewer.id}`,
      owner,
      204,
      { role: "VIEWER" },
    );

    const view = await get(`/api/playlists/${playlist.id}`, viewer).expect(200);
    expect(view.body.role).toBe("VIEWER");
    await expectMutation("patch", `/api/playlists/${playlist.id}`, viewer, 403, {
      name: "Viewer cannot edit",
    });
    await expectMutation("patch", `/api/playlists/${playlist.id}`, editor, 200, {
      name: "Editor can rename",
    });
    await expectMutation("patch", `/api/playlists/${playlist.id}`, editor, 403, {
      visibility: "PUBLIC",
    });
    await expectMutation("put", `/api/playlists/${playlist.id}/members/${outsider.id}`, editor, 403, {
      role: "VIEWER",
    });

    await expectMutation("patch", `/api/playlists/${playlist.id}`, owner, 200, {
      visibility: "PUBLIC",
    });
    const publicView = await get(`/api/playlists/${playlist.id}`, outsider).expect(200);
    expect(publicView.body.role).toBe("PUBLIC");
    await expectMutation("delete", `/api/playlists/${playlist.id}`, outsider, 403);
    await get(`/api/playlists/${playlist.id}/members`, editor).expect(200);
    await get(`/api/playlists/${playlist.id}/members`, viewer).expect(403);
    await expectMutation("delete", `/api/playlists/${playlist.id}`, owner, 204);
  });

  it("rejects duplicate tracks and atomically reorders and compacts positions", async () => {
    const owner = sessions[0];
    if (!owner) {
      throw new Error("Owner fixture was not initialized.");
    }
    const playlist = await createPlaylist(owner, `Order ${runId}`);
    await expectMutation("post", `/api/playlists/${playlist.id}/tracks`, owner, 201, {
      trackIds: demoTrackIds,
    });
    await expectMutation("post", `/api/playlists/${playlist.id}/tracks`, owner, 409, {
      trackIds: [demoTrackIds[0]],
    });
    await expectMutation("put", `/api/playlists/${playlist.id}/order`, owner, 400, {
      trackIds: demoTrackIds.slice(1),
    });

    const reorderedIds = [...demoTrackIds].reverse();
    await expectMutation("put", `/api/playlists/${playlist.id}/order`, owner, 204, {
      trackIds: reorderedIds,
    });
    await expectMutation(
      "delete",
      `/api/playlists/${playlist.id}/tracks/${reorderedIds[1]}`,
      owner,
      204,
    );

    const page = await get(`/api/playlists/${playlist.id}/tracks`, owner).expect(200);
    expect(page.body.items.map(
      (item: { track: { id: string } }) => item.track.id,
    )).toEqual([reorderedIds[0], reorderedIds[2]]);
    expect(page.body.items.map(
      (item: { position: number }) => item.position,
    )).toEqual([0, 1]);
  });

  it("never exposes private track metadata through a public playlist", async () => {
    const owner = sessions[0];
    const outsider = sessions[3];
    if (!owner || !outsider) {
      throw new Error("User fixtures were not initialized.");
    }
    if (!privateTrackId) {
      throw new Error("Private track fixture was not initialized.");
    }
    const playlist = await createPlaylist(owner, `Privacy ${runId}`);
    await expectMutation("post", `/api/playlists/${playlist.id}/tracks`, owner, 201, {
      trackIds: [privateTrackId],
    });
    await expectMutation("patch", `/api/playlists/${playlist.id}`, owner, 200, {
      visibility: "PUBLIC",
    });

    const summary = await get(`/api/playlists/${playlist.id}`, outsider).expect(200);
    expect(summary.body.trackCount).toBe(0);
    await get(`/api/tracks/${privateTrackId}`, outsider).expect(404);
    const page = await get(`/api/playlists/${playlist.id}/tracks`, outsider).expect(200);
    expect(page.body.items).toEqual([]);
    const search = await get(
      `/api/search?q=${encodeURIComponent("Owner private test track")}&type=tracks`,
      outsider,
    ).expect(200);
    expect(search.body.items).toEqual([]);
  });

  it("paginates accessible playlists and filters playlist search results", async () => {
    const owner = sessions[0];
    const outsider = sessions[3];
    if (!owner || !outsider) {
      throw new Error("User fixtures were not initialized.");
    }
    const name = `UniqueFind ${runId}`;
    const playlist = await createPlaylist(owner, name);
    await expectMutation("patch", `/api/playlists/${playlist.id}`, owner, 200, {
      visibility: "PUBLIC",
    });

    const search = await get(
      `/api/search?q=${encodeURIComponent("UniqueFind")}&type=playlists&limit=1`,
      outsider,
    ).expect(200);
    expect(search.body.items).toEqual([
      expect.objectContaining({ type: "playlist", id: playlist.id, name }),
    ]);
  });

  it("invites playlist members by email with owner-only access and validation", async () => {
    const [owner, editor, viewer] = sessions;
    if (!owner || !editor || !viewer) {
      throw new Error("User fixtures were not initialized.");
    }
    const playlist = await createPlaylist(owner, `Email Invite ${runId}`);

    await expectMutation("post", `/api/playlists/${playlist.id}/members`, owner, 204, {
      email: editor.email.toUpperCase(),
      role: "EDITOR",
    });

    const members = await get(`/api/playlists/${playlist.id}/members`, owner).expect(200);
    expect(members.body.items).toEqual([
      expect.objectContaining({ userId: editor.id, role: "EDITOR" }),
    ]);

    await expectMutation("post", `/api/playlists/${playlist.id}/members`, owner, 404, {
      email: `missing-${runId}@example.com`,
      role: "VIEWER",
    });

    await expectMutation("post", `/api/playlists/${playlist.id}/members`, owner, 400, {
      email: owner.email,
      role: "EDITOR",
    });

    await expectMutation("post", `/api/playlists/${playlist.id}/members`, editor, 403, {
      email: viewer.email,
      role: "VIEWER",
    });

    await expectMutation("delete", `/api/playlists/${playlist.id}`, owner, 204);
  });
});

describe("favorite routes", () => {
  it("are idempotent and never return tracks the user cannot access", async () => {
    const owner = sessions[0];
    const outsider = sessions[3];
    if (!owner || !outsider) {
      throw new Error("User fixtures were not initialized.");
    }
    const trackId = demoTrackIds[0];
    await get("/api/me/favorites", owner).expect(200);
    await get("/api/me/favorites").expect(401);

    await expectMutation("put", `/api/me/favorites/${trackId}`, owner, 204);
    await expectMutation("put", `/api/me/favorites/${trackId}`, owner, 204);
    let favorites = await get("/api/me/favorites", owner).expect(200);
    expect(favorites.body.items.filter(
      (track: { id: string }) => track.id === trackId,
    )).toHaveLength(1);

    if (!privateTrackId) {
      throw new Error("Private track fixture was not initialized.");
    }
    await expectMutation("put", `/api/me/favorites/${privateTrackId}`, outsider, 404);
    await expectMutation("delete", `/api/me/favorites/${trackId}`, owner, 204);
    await expectMutation("delete", `/api/me/favorites/${trackId}`, owner, 204);
    favorites = await get("/api/me/favorites", owner).expect(200);
    expect(favorites.body.items.some(
      (track: { id: string }) => track.id === trackId,
    )).toBe(false);
  });
});
