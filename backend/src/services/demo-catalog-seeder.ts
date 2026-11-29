import { createHash, randomBytes } from "node:crypto";
import { Readable } from "node:stream";
import argon2 from "argon2";
import type { PrismaClient } from "@prisma/client";

import type { AudioStorage } from "../storage/audio-storage.js";

const SAMPLE_RATE = 22_050;
const DURATION_MS = 1000;
const LICENSE_NAME = "CC0-1.0";
const SOURCE_ATTRIBUTION =
  "Audio original sintetizado para demostración por SoundVault; CC0 1.0.";

const artistDefinitions = [
  { name: "Aurora de Papel", normalizedName: "aurora-de-papel" },
  { name: "Río Estelar", normalizedName: "rio-estelar" },
  { name: "Jardín Modular", normalizedName: "jardin-modular" },
] as const;

const albumDefinitions = [
  { title: "Luz de Invierno", artistIndex: 0 },
  { title: "Mareas Quietas", artistIndex: 1 },
  { title: "Geometría Verde", artistIndex: 2 },
] as const;

const trackDefinitions = [
  { title: "Primer Resplandor", albumIndex: 0, frequency: 220 },
  { title: "Papel al Viento", albumIndex: 0, frequency: 247 },
  { title: "Cielo de Tinta", albumIndex: 0, frequency: 262 },
  { title: "Luz entre Hojas", albumIndex: 0, frequency: 294 },
  { title: "Costa Serena", albumIndex: 1, frequency: 330 },
  { title: "Bruma Azul", albumIndex: 1, frequency: 349 },
  { title: "Río de Cristal", albumIndex: 1, frequency: 392 },
  { title: "Jardín Circular", albumIndex: 2, frequency: 440 },
  { title: "Patrones de Musgo", albumIndex: 2, frequency: 494 },
  { title: "Semilla Solar", albumIndex: 2, frequency: 523 },
] as const;

function createWaveFile(frequency: number): Buffer {
  const frameCount = (SAMPLE_RATE * DURATION_MS) / 1000;
  const dataLength = frameCount * 2;
  const wav = Buffer.alloc(44 + dataLength);

  wav.write("RIFF", 0);
  wav.writeUInt32LE(36 + dataLength, 4);
  wav.write("WAVE", 8);
  wav.write("fmt ", 12);
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20);
  wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(SAMPLE_RATE, 24);
  wav.writeUInt32LE(SAMPLE_RATE * 2, 28);
  wav.writeUInt16LE(2, 32);
  wav.writeUInt16LE(16, 34);
  wav.write("data", 36);
  wav.writeUInt32LE(dataLength, 40);

  for (let frame = 0; frame < frameCount; frame += 1) {
    const fade = Math.min(1, frame / 256, (frameCount - frame) / 256);
    const sample = Math.round(
      Math.sin((2 * Math.PI * frequency * frame) / SAMPLE_RATE)
      * 0.18
      * fade
      * 32_767,
    );
    wav.writeInt16LE(sample, 44 + frame * 2);
  }

  return wav;
}

async function checksumOfStream(stream: Readable): Promise<string> {
  const hash = createHash("sha256");
  for await (const chunk of stream) {
    hash.update(chunk);
  }
  return hash.digest("hex");
}

export async function seedDemoCatalog(
  client: PrismaClient,
  audioStorage: AudioStorage,
): Promise<void> {
  const systemPasswordHash = await argon2.hash(randomBytes(32), {
    type: argon2.argon2id,
    memoryCost: 19_456,
    timeCost: 2,
    parallelism: 1,
  });

  const uploader = await client.user.upsert({
    where: { email: "demo-catalog@soundvault.invalid" },
    create: {
      email: "demo-catalog@soundvault.invalid",
      passwordHash: systemPasswordHash,
      displayName: "SoundVault Demo Catalog",
    },
    update: {
      displayName: "SoundVault Demo Catalog",
    },
    select: { id: true },
  });

  const artists = await Promise.all(artistDefinitions.map((artist) => (
    client.artist.upsert({
      where: { normalizedName: artist.normalizedName },
      create: artist,
      update: { name: artist.name },
      select: { id: true },
    })
  )));

  const albums = await Promise.all(albumDefinitions.map((album) => {
    const artistId = artists[album.artistIndex].id;
    return client.album.upsert({
      where: {
        artistId_title: {
          artistId,
          title: album.title,
        },
      },
      create: {
        title: album.title,
        artistId,
      },
      update: {},
      select: { id: true, artistId: true },
    });
  }));

  for (const [index, trackDefinition] of trackDefinitions.entries()) {
    const audio = createWaveFile(trackDefinition.frequency);
    const checksum = createHash("sha256").update(audio).digest("hex");
    const storageKey = `demo/track-${String(index + 1).padStart(2, "0")}.wav`;
    const existingMetadata = await audioStorage.getMetadata(storageKey);

    if (
      !existingMetadata
      || existingMetadata.mimeType !== "audio/wav"
      || existingMetadata.sizeBytes !== BigInt(audio.byteLength)
      || await checksumOfStream(await audioStorage.read(storageKey)) !== checksum
    ) {
      await audioStorage.write(storageKey, Readable.from([audio]), "audio/wav");
    }

    const album = albums[trackDefinition.albumIndex];
    await client.track.upsert({
      where: { storageKey },
      create: {
        title: trackDefinition.title,
        artistId: album.artistId,
        albumId: album.id,
        uploadedById: uploader.id,
        visibility: "PUBLIC",
        durationMs: DURATION_MS,
        mimeType: "audio/wav",
        sizeBytes: BigInt(audio.byteLength),
        licenseName: LICENSE_NAME,
        sourceAttribution: SOURCE_ATTRIBUTION,
        storageKey,
        checksum,
      },
      update: {
        title: trackDefinition.title,
        artistId: album.artistId,
        albumId: album.id,
        visibility: "PUBLIC",
        durationMs: DURATION_MS,
        mimeType: "audio/wav",
        sizeBytes: BigInt(audio.byteLength),
        licenseName: LICENSE_NAME,
        sourceAttribution: SOURCE_ATTRIBUTION,
        checksum,
      },
    });
  }
}
