import { createHash, randomUUID } from "node:crypto";
import { createReadStream } from "node:fs";
import { rm, stat } from "node:fs/promises";
import { fileTypeFromFile } from "file-type";
import {
  CouldNotDetermineFileTypeError,
  FieldDecodingError,
  parseFile,
  UnexpectedFileContentError,
  UnsupportedFileTypeError,
} from "music-metadata";
import { z } from "zod";

import type { BackendEnvironment } from "../config/env-schema.js";
import { HttpError } from "../errors/http-error.js";
import type {
  PublicTrackRecord,
  TrackRepository,
} from "../repositories/track-repository.js";
import type { AudioStorage } from "../storage/audio-storage.js";
import type { UploadedAudio } from "../types/uploaded-audio.js";
import { toPublicTrack, type PublicTrack } from "./track-service.js";

const AllowedAudioTypeSchema = z.enum([
  "audio/mpeg",
  "audio/mp4",
  "audio/ogg",
  "audio/wav",
  "audio/flac",
]);

const ExtractedMetadataSchema = z.object({
  durationSeconds: z.number().finite().positive().optional(),
  title: z.string().optional(),
  artist: z.string().optional(),
  album: z.string().optional(),
}).strict();

const MetadataValueSchema = z.string().trim().min(1).max(200);
const ArtistValueSchema = z.string().trim().min(1).max(150);
const AlbumValueSchema = z.string().trim().min(1).max(200);
const LicenseValueSchema = z.string().trim().min(1).max(100);

const extensionByMime = {
  "audio/mpeg": "mp3",
  "audio/mp4": "m4a",
  "audio/ogg": "ogg",
  "audio/wav": "wav",
  "audio/flac": "flac",
} as const;

type UploadedTrackInput = Parameters<TrackRepository["createUploadedTrack"]>[0];

export interface UploadedTrackWriter {
  createUploadedTrack(input: UploadedTrackInput): Promise<PublicTrackRecord>;
}

function cleanTag(value: string | undefined): string | undefined {
  const cleaned = value?.split("").map((character) => {
    const code = character.charCodeAt(0);
    return code < 32 || code === 127 ? " " : character;
  }).join("").replace(/\s+/g, " ").trim();
  return cleaned || undefined;
}

async function checksumPersistedAudio(
  storage: AudioStorage,
  storageKey: string,
): Promise<{ checksum: string; sizeBytes: bigint }> {
  const hash = createHash("sha256");
  let sizeBytes = 0n;
  const audio = await storage.read(storageKey);
  for await (const chunk of audio) {
    hash.update(chunk);
    sizeBytes += BigInt(chunk.length);
  }
  return {
    checksum: hash.digest("hex"),
    sizeBytes,
  };
}

export class AudioUploadService {
  constructor(
    private readonly repository: UploadedTrackWriter,
    private readonly storage: AudioStorage,
    private readonly configuration: BackendEnvironment,
  ) {}

  async create(userId: string, upload: UploadedAudio): Promise<PublicTrack> {
    let temporaryRemoved = false;
    let storageKey: string | undefined;
    let storageWritten = false;

    try {
      const fileStat = await stat(upload.temporaryPath, { bigint: true });
      if (fileStat.size === 0n || fileStat.size > BigInt(this.configuration.UPLOAD_MAX_BYTES)) {
        throw new HttpError(413, "PAYLOAD_TOO_LARGE", "El archivo supera el límite permitido.");
      }

      const detectedType = await fileTypeFromFile(upload.temporaryPath);
      const mimeType = AllowedAudioTypeSchema.safeParse(detectedType?.mime);
      if (!mimeType.success) {
        throw new HttpError(415, "UNSUPPORTED_MEDIA_TYPE", "Formato de audio no permitido.");
      }

      let parsedAudio;
      try {
        parsedAudio = await parseFile(upload.temporaryPath, {
          duration: true,
          skipCovers: true,
        });
      } catch (error: unknown) {
        if (
          error instanceof CouldNotDetermineFileTypeError
          || error instanceof UnsupportedFileTypeError
          || error instanceof UnexpectedFileContentError
          || error instanceof FieldDecodingError
        ) {
          throw new HttpError(
            415,
            "UNSUPPORTED_MEDIA_TYPE",
            "No se pudo validar el archivo de audio.",
          );
        }
        throw error;
      }
      const extracted = ExtractedMetadataSchema.safeParse({
        durationSeconds: parsedAudio.format.duration,
        title: parsedAudio.common.title,
        artist: parsedAudio.common.artist,
        album: parsedAudio.common.album,
      });
      if (!extracted.success) {
        throw new HttpError(415, "UNSUPPORTED_MEDIA_TYPE", "No se pudo validar el archivo de audio.");
      }

      const durationSeconds = extracted.data.durationSeconds;
      if (!durationSeconds) {
        throw new HttpError(400, "METADATA_REQUIRED", "No se pudo obtener la duración del audio.");
      }
      if (durationSeconds > this.configuration.UPLOAD_MAX_DURATION_SECONDS) {
        throw new HttpError(400, "DURATION_LIMIT_EXCEEDED", "La duración supera el límite permitido.");
      }

      const title = MetadataValueSchema.safeParse(
        cleanTag(upload.metadata.title ?? extracted.data.title),
      );
      const artistName = ArtistValueSchema.safeParse(
        cleanTag(upload.metadata.artistName ?? extracted.data.artist),
      );
      if (!title.success || !artistName.success) {
        throw new HttpError(400, "METADATA_REQUIRED", "Se requieren título y artista válidos.");
      }

      let albumTitle: string | undefined;
      if (upload.metadata.albumTitle) {
        const parsedAlbum = AlbumValueSchema.safeParse(cleanTag(upload.metadata.albumTitle));
        if (!parsedAlbum.success) {
          throw new HttpError(400, "METADATA_REQUIRED", "El álbum no es válido.");
        }
        albumTitle = parsedAlbum.data;
      } else {
        const parsedAlbum = AlbumValueSchema.safeParse(cleanTag(extracted.data.album));
        if (parsedAlbum.success) {
          albumTitle = parsedAlbum.data;
        }
      }

      const licenseName = upload.metadata.licenseName
        ? LicenseValueSchema.safeParse(cleanTag(upload.metadata.licenseName))
        : undefined;
      if (licenseName && !licenseName.success) {
        throw new HttpError(400, "VALIDATION_ERROR", "Solicitud no válida.");
      }

      const durationMs = Math.round(durationSeconds * 1000);
      if (!Number.isSafeInteger(durationMs) || durationMs <= 0) {
        throw new HttpError(400, "METADATA_REQUIRED", "No se pudo validar la duración del audio.");
      }
      storageKey = `uploads/${userId}/${randomUUID()}.${extensionByMime[mimeType.data]}`;
      await this.storage.write(
        storageKey,
        createReadStream(upload.temporaryPath),
        mimeType.data,
      );
      storageWritten = true;

      const storedMetadata = await this.storage.getMetadata(storageKey);
      if (
        !storedMetadata
        || storedMetadata.mimeType !== mimeType.data
        || storedMetadata.sizeBytes !== fileStat.size
      ) {
        throw new Error("Persisted audio metadata does not match the upload.");
      }
      const persistedAudio = await checksumPersistedAudio(this.storage, storageKey);
      if (persistedAudio.sizeBytes !== fileStat.size) {
        throw new Error("Persisted audio size does not match the upload.");
      }

      await rm(upload.temporaryDirectory, { recursive: true, force: true });
      temporaryRemoved = true;

      const record = await this.repository.createUploadedTrack({
        title: title.data,
        artistName: artistName.data,
        normalizedArtistName: artistName.data.normalize("NFKC").toLowerCase(),
        ...(albumTitle ? { albumTitle } : {}),
        uploadedById: userId,
        mimeType: mimeType.data,
        sizeBytes: persistedAudio.sizeBytes,
        durationMs,
        licenseName: licenseName?.success ? licenseName.data : "User-authorized",
        storageKey,
        checksum: persistedAudio.checksum,
      });
      return toPublicTrack(record);
    } catch (error: unknown) {
      if (storageWritten && storageKey) {
        await this.storage.delete(storageKey);
      }
      throw error;
    } finally {
      if (!temporaryRemoved) {
        await rm(upload.temporaryDirectory, { recursive: true, force: true });
      }
    }
  }
}
