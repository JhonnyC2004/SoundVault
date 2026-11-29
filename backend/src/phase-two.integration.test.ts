import { createHash, randomUUID } from "node:crypto";
import { Readable } from "node:stream";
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
const emailPrefix = `phase-two-${runId}`;
const uploadedArtistName = `Private Artist ${runId}`;
const uploadedAlbumTitle = `Private Album ${runId}`;
const app = createApp({
  ...env,
  RATE_LIMIT_UPLOAD_MAX: 100,
});
const csrfResponseSchema = z.object({ csrfToken: z.string().min(1) }).strict();
const uploadResponseSchema = z.object({
  track: z.object({ id: z.string().uuid() }).passthrough(),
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

function waveFile(durationMs = 1000): Buffer {
  const sampleRate = 8_000;
  const sampleCount = (sampleRate * durationMs) / 1000;
  const dataLength = sampleCount * 2;
  const wav = Buffer.alloc(44 + dataLength);
  wav.write("RIFF", 0);
  wav.writeUInt32LE(36 + dataLength, 4);
  wav.write("WAVE", 8);
  wav.write("fmt ", 12);
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20);
  wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(sampleRate, 24);
  wav.writeUInt32LE(sampleRate * 2, 28);
  wav.writeUInt16LE(2, 32);
  wav.writeUInt16LE(16, 34);
  wav.write("data", 36);
  wav.writeUInt32LE(dataLength, 40);
  return wav;
}

function cookies(response: SupertestResponse): string[] {
  const header: unknown = response.headers["set-cookie"];
  return Array.isArray(header)
    ? header.filter((value): value is string => typeof value === "string")
    : [];
}

async function getCsrf(target: Express = app): Promise<Csrf> {
  const response = await request(target)
    .get("/api/auth/csrf")
    .set("Origin", env.CORS_ORIGIN);
  const { csrfToken } = csrfResponseSchema.parse(response.body);
  const cookie = cookies(response)
    .find((value) => value.startsWith(`${CSRF_COOKIE_NAME}=`));
  if (!cookie) {
    throw new Error("CSRF cookie was not set.");
  }
  return { token: csrfToken, cookie: cookie.split(";")[0] };
}

async function registerUser(email: string): Promise<Session> {
  const csrf = await getCsrf();
  const response = await request(app)
    .post("/api/auth/register")
    .set("Origin", env.CORS_ORIGIN)
    .set("Cookie", csrf.cookie)
    .set("X-CSRF-Token", csrf.token)
    .send({
      email,
      password: "correct-horse-battery-42",
      displayName: "Phase Two",
    });
  if (response.status !== 201) {
    throw new Error("Could not register phase-two test user.");
  }
  const sessionCookie = cookies(response)
    .find((value) => value.startsWith(`${SESSION_COOKIE_NAME}=`));
  if (!sessionCookie) {
    throw new Error("Session cookie was not set.");
  }
  return {
    id: z.string().uuid().parse(response.body.user.id),
    email,
    cookie: sessionCookie.split(";")[0],
  };
}

function attachUpload(
  target: Express,
  user: Session,
  csrf: Csrf,
  audio: Buffer,
  metadata: Record<string, string>,
) {
  let uploadRequest = request(target)
    .post("/api/tracks")
    .set("Origin", env.CORS_ORIGIN)
    .set("Cookie", `${user.cookie}; ${csrf.cookie}`)
    .set("X-CSRF-Token", csrf.token);
  for (const [name, value] of Object.entries(metadata)) {
    uploadRequest = uploadRequest.field(name, value);
  }
  return uploadRequest.attach("audio", audio, "client-name.wav");
}

let connected = false;

beforeAll(async () => {
  await prisma.$connect();
  connected = true;
  await seedDemoCatalog(prisma, new LocalAudioStorage(env.AUDIO_STORAGE_DIR));
});

afterAll(async () => {
  if (connected) {
    const uploads = await prisma.track.findMany({
      where: {
        OR: [
          { uploadedBy: { email: { startsWith: emailPrefix } } },
          { storageKey: { startsWith: `test/${runId}/` } },
        ],
      },
      select: { storageKey: true },
    });
    const storage = new LocalAudioStorage(env.AUDIO_STORAGE_DIR);
    await Promise.all(uploads.map((upload) => storage.delete(upload.storageKey)));
    await prisma.track.deleteMany({
      where: {
        OR: [
          { uploadedBy: { email: { startsWith: emailPrefix } } },
          { storageKey: { startsWith: `test/${runId}/` } },
        ],
      },
    });
    await prisma.album.deleteMany({
      where: { title: uploadedAlbumTitle },
    });
    await prisma.artist.deleteMany({
      where: { normalizedName: uploadedArtistName.normalize("NFKC").toLowerCase() },
    });
    await prisma.user.deleteMany({
      where: { email: { startsWith: emailPrefix } },
    });
  }
  await prisma.$disconnect();
});

describe("catalog and search API", () => {
  it("paginates artists and albums and searches authorized public content", async () => {
    const artistsFirst = await request(app)
      .get("/api/artists")
      .query({ limit: 1 });
    expect(artistsFirst.status).toBe(200);
    expect(artistsFirst.body.items).toHaveLength(1);
    expect(artistsFirst.body.nextCursor).toEqual(expect.any(String));

    const artistsSecond = await request(app)
      .get("/api/artists")
      .query({ limit: 1, cursor: artistsFirst.body.nextCursor });
    expect(artistsSecond.status).toBe(200);
    expect(artistsSecond.body.items[0].id).not.toBe(artistsFirst.body.items[0].id);

    const albums = await request(app).get("/api/albums").query({ limit: 2 });
    expect(albums.status).toBe(200);
    expect(albums.body.items).toHaveLength(2);
    expect(albums.body.nextCursor).toEqual(expect.any(String));

    const search = await request(app)
      .get("/api/search")
      .query({ q: "Primer Resplandor", type: "tracks", limit: 1 });
    expect(search.status).toBe(200);
    expect(search.body.items[0]).toMatchObject({
      type: "track",
      title: "Primer Resplandor",
    });
    expect(JSON.stringify(search.body)).not.toContain("storageKey");

    const artistSearch = await request(app)
      .get("/api/search")
      .query({ q: "Aurora de Papel", type: "artists" });
    expect(artistSearch.body.items[0]).toMatchObject({
      type: "artist",
      name: "Aurora de Papel",
    });

    const mixedFirstPage = await request(app)
      .get("/api/search")
      .query({ q: "Papel", type: "all", limit: 1 });
    expect(mixedFirstPage.status).toBe(200);
    expect(mixedFirstPage.body.nextCursor).toEqual(expect.any(String));
    const mixedSecondPage = await request(app)
      .get("/api/search")
      .query({
        q: "Papel",
        type: "all",
        limit: 1,
        cursor: mixedFirstPage.body.nextCursor,
      });
    expect(mixedSecondPage.status).toBe(200);
    expect(mixedSecondPage.body.items[0].id)
      .not.toBe(mixedFirstPage.body.items[0].id);
  });

  it("returns paginated artist discography and album tracks", async () => {
    const artist = await prisma.artist.findUniqueOrThrow({
      where: { normalizedName: "aurora-de-papel" },
      select: { id: true },
    });
    const album = await prisma.album.findFirstOrThrow({
      where: { artistId: artist.id },
      select: { id: true },
    });
    const artistPage = await request(app)
      .get(`/api/artists/${artist.id}`)
      .query({ limit: 1 });
    expect(artistPage.status).toBe(200);
    expect(artistPage.body.artist.id).toBe(artist.id);
    expect(artistPage.body.albums.items).toHaveLength(1);

    const albumTracks = await request(app)
      .get(`/api/albums/${album.id}/tracks`)
      .query({ limit: 2 });
    expect(albumTracks.status).toBe(200);
    expect(albumTracks.body.items).toHaveLength(2);
  });
});

describe("play history API", () => {
  it("requires a session, records an authorized play idempotently and paginates history", async () => {
    const user = await registerUser(`${emailPrefix}-history@example.test`);
    const csrf = await getCsrf();
    const track = await prisma.track.findUniqueOrThrow({
      where: { storageKey: "demo/track-01.wav" },
      select: { id: true, durationMs: true },
    });
    const body = {
      id: randomUUID(),
      trackId: track.id,
      progressMs: track.durationMs,
    };
    const create = () => request(app)
      .post("/api/me/history")
      .set("Origin", env.CORS_ORIGIN)
      .set("Cookie", `${user.cookie}; ${csrf.cookie}`)
      .set("X-CSRF-Token", csrf.token)
      .send(body);

    expect((await create()).status).toBe(201);
    expect((await create()).status).toBe(200);

    const historyFixtures = Array.from({ length: 51 }, (_, index) => ({
      id: randomUUID(),
      userId: user.id,
      trackId: track.id,
      playedAt: new Date(Date.now() + index * 1000),
      progressMs: index,
    }));
    await prisma.playHistory.createMany({ data: historyFixtures });
    const history = await request(app)
      .get("/api/me/history")
      .set("Cookie", user.cookie);
    expect(history.status).toBe(200);
    expect(history.body.items).toHaveLength(50);
    expect(history.body.nextCursor).toEqual(expect.any(String));
    expect(history.body.items[0].playedAt)
      .toBe(historyFixtures[historyFixtures.length - 1].playedAt.toISOString());
    expect(history.body.items[0]).toMatchObject({
      track: { id: track.id },
    });
    const nextHistoryPage = await request(app)
      .get("/api/me/history")
      .set("Cookie", user.cookie)
      .query({ limit: 1, cursor: history.body.nextCursor });
    expect(nextHistoryPage.status).toBe(200);
    expect(nextHistoryPage.body.items[0].id).not.toBe(history.body.items[0].id);

    const invalidProgress = await request(app)
      .post("/api/me/history")
      .set("Origin", env.CORS_ORIGIN)
      .set("Cookie", `${user.cookie}; ${csrf.cookie}`)
      .set("X-CSRF-Token", csrf.token)
      .send({ ...body, id: randomUUID(), progressMs: track.durationMs + 1 });
    expect(invalidProgress.status).toBe(400);

    const unauthenticated = await request(app).get("/api/me/history");
    expect(unauthenticated.status).toBe(401);
  });
});

describe("authorized upload API", () => {
  it("detects actual WAV content, stores checksummed private audio and streams only to its owner", async () => {
    const user = await registerUser(`${emailPrefix}-upload@example.test`);
    const csrf = await getCsrf();
    const audio = waveFile();
    const response = await attachUpload(app, user, csrf, audio, {
      rightsConfirmed: "true",
      title: "Private upload",
      artistName: uploadedArtistName,
      albumTitle: uploadedAlbumTitle,
    });

    expect(response.status).toBe(201);
    expect(response.body.track).toMatchObject({
      title: "Private upload",
      mimeType: "audio/wav",
      durationMs: 1000,
      licenseName: "User-authorized",
    });
    const uploadedTrackId = uploadResponseSchema.parse(response.body).track.id;
    expect(JSON.stringify(response.body)).not.toContain("storageKey");
    expect(JSON.stringify(response.body)).not.toContain("temporaryDirectory");

    const saved = await prisma.track.findUniqueOrThrow({
      where: { id: uploadedTrackId },
      select: {
        storageKey: true,
        checksum: true,
        sizeBytes: true,
        visibility: true,
        uploadedById: true,
      },
    });
    expect(saved.visibility).toBe("PRIVATE");
    expect(saved.uploadedById).toBe(user.id);
    expect(saved.sizeBytes).toBe(BigInt(audio.byteLength));
    expect(saved.checksum).toBe(createHash("sha256").update(audio).digest("hex"));
    const privateArtist = await prisma.artist.findFirstOrThrow({
      where: { tracks: { some: { id: uploadedTrackId } } },
      select: { id: true },
    });
    const visitorSearch = await request(app)
      .get("/api/search")
      .query({ q: uploadedArtistName, type: "artists" });
    const ownerSearch = await request(app)
      .get("/api/search")
      .set("Cookie", user.cookie)
      .query({ q: uploadedArtistName, type: "artists" });
    const visitorAlbumSearch = await request(app)
      .get("/api/search")
      .query({ q: uploadedAlbumTitle, type: "albums" });
    expect(visitorSearch.body.items).toHaveLength(0);
    expect(ownerSearch.body.items[0].id).toBe(privateArtist.id);
    expect(visitorAlbumSearch.body.items).toHaveLength(0);

    const ownerMetadata = await request(app)
      .get(`/api/tracks/${uploadedTrackId}`)
      .set("Cookie", user.cookie);
    const visitorMetadata = await request(app).get(`/api/tracks/${uploadedTrackId}`);
    expect(ownerMetadata.status).toBe(200);
    expect(JSON.stringify(ownerMetadata.body)).not.toContain("storageKey");
    expect(visitorMetadata.status).toBe(404);

    const ownerStream = await request(app)
      .get(`/api/tracks/${uploadedTrackId}/stream`)
      .set("Cookie", user.cookie)
      .buffer(true)
      .parse((stream, callback) => {
        const chunks: Buffer[] = [];
        stream.on("data", (chunk: Buffer) => chunks.push(chunk));
        stream.on("end", () => callback(null, Buffer.concat(chunks)));
      });
    expect(ownerStream.status).toBe(200);
    expect(ownerStream.body).toEqual(audio);

    const ownerRange = await request(app)
      .get(`/api/tracks/${uploadedTrackId}/stream`)
      .set("Cookie", user.cookie)
      .set("Range", "bytes=0-3")
      .buffer(true)
      .parse((stream, callback) => {
        const responseChunks: Buffer[] = [];
        stream.on("data", (chunk: Buffer) => responseChunks.push(chunk));
        stream.on("end", () => callback(null, Buffer.concat(responseChunks)));
      });
    expect(ownerRange.status).toBe(206);
    expect(ownerRange.body).toEqual(audio.subarray(0, 4));

    const visitorStream = await request(app)
      .get(`/api/tracks/${uploadedTrackId}/stream`);
    expect(visitorStream.status).toBe(404);
    expect(JSON.stringify(visitorStream.body)).not.toContain(saved.storageKey);
    const visitorRange = await request(app)
      .get(`/api/tracks/${uploadedTrackId}/stream`)
      .set("Range", "bytes=0-3");
    expect(visitorRange.status).toBe(404);

    const storage = new LocalAudioStorage(env.AUDIO_STORAGE_DIR);
    await storage.delete(saved.storageKey);
    await prisma.track.delete({ where: { id: uploadedTrackId } });
  });

  it("rejects spoofed MIME, missing required metadata and byte limits without records", async () => {
    const user = await registerUser(`${emailPrefix}-invalid-upload@example.test`);
    const csrf = await getCsrf();
    const spoofed = await attachUpload(app, user, csrf, Buffer.from("not audio"), {
      rightsConfirmed: "true",
      title: "Spoofed",
      artistName: "Spoofed Artist",
    });
    expect(spoofed.status).toBe(415);

    const missingMetadata = await attachUpload(app, user, csrf, waveFile(), {
      rightsConfirmed: "true",
    });
    expect(missingMetadata.status).toBe(400);
    expect(missingMetadata.body.error.code).toBe("METADATA_REQUIRED");

    const sizeLimitedApp = createApp({
      ...env,
      UPLOAD_MAX_BYTES: 128,
      RATE_LIMIT_UPLOAD_MAX: 100,
    });
    const tooLarge = await attachUpload(sizeLimitedApp, user, csrf, waveFile(), {
      rightsConfirmed: "true",
      title: "Too Large",
      artistName: "Size Artist",
    });
    expect(tooLarge.status).toBe(413);
    expect(tooLarge.body.error.code).toBe("PAYLOAD_TOO_LARGE");

    const durationLimitedApp = createApp({
      ...env,
      UPLOAD_MAX_DURATION_SECONDS: 1,
      RATE_LIMIT_UPLOAD_MAX: 100,
    });
    const tooLong = await attachUpload(durationLimitedApp, user, csrf, waveFile(2000), {
      rightsConfirmed: "true",
      title: "Too Long",
      artistName: "Duration Artist",
    });
    expect(tooLong.status).toBe(400);
    expect(tooLong.body.error.code).toBe("DURATION_LIMIT_EXCEEDED");
  });

  it("limits upload attempts before parsing subsequent bodies", async () => {
    const user = await registerUser(`${emailPrefix}-upload-rate@example.test`);
    const limitedApp = createApp({
      ...env,
      RATE_LIMIT_UPLOAD_MAX: 1,
    });
    const csrf = await getCsrf(limitedApp);
    const send = () => attachUpload(limitedApp, user, csrf, Buffer.from("bad"), {
      rightsConfirmed: "true",
      title: "Bad",
      artistName: "Bad",
    });
    expect((await send()).status).toBe(415);
    const limited = await send();
    expect(limited.status).toBe(429);
    expect(limited.headers["retry-after"]).toBeDefined();
  });
});

describe("HTTP Range stream API", () => {
  it("serves full and bounded content with RFC byte-range headers", async () => {
    const track = await prisma.track.findUniqueOrThrow({
      where: { storageKey: "demo/track-01.wav" },
      select: { id: true },
    });
    const storage = new LocalAudioStorage(env.AUDIO_STORAGE_DIR);
    const chunks: Buffer[] = [];
    for await (const chunk of await storage.read("demo/track-01.wav")) {
      chunks.push(Buffer.from(chunk));
    }
    const bytes = Buffer.concat(chunks);

    const full = await request(app)
      .get(`/api/tracks/${track.id}/stream`)
      .buffer(true)
      .parse((stream, callback) => {
        const responseChunks: Buffer[] = [];
        stream.on("data", (chunk: Buffer) => responseChunks.push(chunk));
        stream.on("end", () => callback(null, Buffer.concat(responseChunks)));
      });
    expect(full.status).toBe(200);
    expect(full.headers["accept-ranges"]).toBe("bytes");
    expect(full.headers["content-length"]).toBe(String(bytes.byteLength));
    expect(full.body).toEqual(bytes);

    const boundedRanges = [
      { header: "bytes=0-3", expectedStart: 0, expectedEnd: 3 },
      { header: "bytes=4-", expectedStart: 4, expectedEnd: bytes.byteLength - 1 },
      { header: "bytes=-4", expectedStart: bytes.byteLength - 4, expectedEnd: bytes.byteLength - 1 },
    ];
    for (const range of boundedRanges) {
      const partial = await request(app)
        .get(`/api/tracks/${track.id}/stream`)
        .set("Range", range.header)
        .buffer(true)
        .parse((stream, callback) => {
          const responseChunks: Buffer[] = [];
          stream.on("data", (chunk: Buffer) => responseChunks.push(chunk));
          stream.on("end", () => callback(null, Buffer.concat(responseChunks)));
        });
      expect(partial.status).toBe(206);
      expect(partial.headers["content-range"])
        .toBe(`bytes ${range.expectedStart}-${range.expectedEnd}/${bytes.byteLength}`);
      expect(partial.headers["content-length"])
        .toBe(String(range.expectedEnd - range.expectedStart + 1));
      expect(partial.body).toEqual(bytes.subarray(range.expectedStart, range.expectedEnd + 1));
    }

    for (const range of ["bytes=999999999-", "bytes=-0", "bytes=0-1,4-5", "bytes=bad"]) {
      const unsatisfiable = await request(app)
        .get(`/api/tracks/${track.id}/stream`)
        .set("Range", range);
      expect(unsatisfiable.status).toBe(416);
      expect(unsatisfiable.headers["content-range"])
        .toBe(`bytes */${bytes.byteLength}`);
    }
  });

  it("returns an unsatisfiable range for empty audio without opening invalid offsets", async () => {
    const seededTrack = await prisma.track.findUniqueOrThrow({
      where: { storageKey: "demo/track-01.wav" },
      select: {
        artistId: true,
        albumId: true,
        uploadedById: true,
      },
    });
    const storageKey = `test/${runId}/empty.wav`;
    await new LocalAudioStorage(env.AUDIO_STORAGE_DIR)
      .write(storageKey, Readable.from([]), "audio/wav");
    const track = await prisma.track.create({
      data: {
        title: "Empty range fixture",
        artistId: seededTrack.artistId,
        albumId: seededTrack.albumId,
        uploadedById: seededTrack.uploadedById,
        visibility: "PUBLIC",
        durationMs: 1000,
        mimeType: "audio/wav",
        sizeBytes: 0n,
        licenseName: "CC0-1.0",
        storageKey,
        checksum: createHash("sha256").digest("hex"),
      },
      select: { id: true },
    });

    const unsatisfiable = await request(app)
      .get(`/api/tracks/${track.id}/stream`)
      .set("Range", "bytes=0-0");
    expect(unsatisfiable.status).toBe(416);
    expect(unsatisfiable.headers["content-range"]).toBe("bytes */0");

    const empty = await request(app).get(`/api/tracks/${track.id}/stream`);
    expect(empty.status).toBe(200);
    expect(empty.headers["content-length"]).toBe("0");
  });
});
