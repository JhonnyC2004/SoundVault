import type { BackendEnvironment } from "../config/env-schema.js";
import type { AudioStorage } from "./audio-storage.js";
import { LocalAudioStorage } from "./local-audio-storage.js";

export type AudioStorageProvider = "local" | "s3";

export interface S3StorageConfig {
  bucket: string;
  region: string;
  endpoint?: string;
}

/**
 * Resolves the configured AudioStorage adapter.
 * Keeping this seam centralized allows swapping LocalAudioStorage for an
 * S3 / Cloudflare R2 client without touching controllers or stream services.
 */
export function createAudioStorage(
  configuration: Pick<BackendEnvironment, "AUDIO_STORAGE_DIR" | "AUDIO_STORAGE_PROVIDER">,
  s3AdapterFactory?: (provider: "s3") => AudioStorage,
): AudioStorage {
  const provider: AudioStorageProvider = configuration.AUDIO_STORAGE_PROVIDER ?? "local";
  if (provider === "s3") {
    if (!s3AdapterFactory) {
      throw new Error(
        "AUDIO_STORAGE_PROVIDER=s3 requires registering an S3/R2 AudioStorage adapter (e.g. @aws-sdk/client-s3).",
      );
    }
    return s3AdapterFactory("s3");
  }
  return new LocalAudioStorage(configuration.AUDIO_STORAGE_DIR);
}
