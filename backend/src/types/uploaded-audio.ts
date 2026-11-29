import type { UploadMetadata } from "../validators/catalog-schemas.js";

export interface UploadedAudio {
  temporaryDirectory: string;
  temporaryPath: string;
  metadata: UploadMetadata;
}

declare module "express-serve-static-core" {
  interface Locals {
    uploadedAudio?: UploadedAudio;
  }
}
