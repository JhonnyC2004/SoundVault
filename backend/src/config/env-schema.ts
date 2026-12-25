import { z } from "zod";

export const BackendEnvSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  DATABASE_URL: z.string().url(),
  DATABASE_TEST_URL: z.string().url().optional(),
  JWT_SECRET: z.string().min(32),
  JWT_ISSUER: z.string().min(1).default("soundvault"),
  JWT_AUDIENCE: z.string().min(1).default("soundvault-api"),
  SESSION_TTL_SECONDS: z.coerce.number().int().min(60).max(86_400).default(3600),
  CORS_ORIGIN: z.string().url(),
  AUDIO_STORAGE_DIR: z.string().min(1).default("./.data/audio"),
  AUDIO_STORAGE_PROVIDER: z.enum(["local", "s3"]).default("local"),
  RATE_LIMIT_WINDOW_MS: z.coerce.number().int().min(1000).default(900_000),
  RATE_LIMIT_CSRF_MAX: z.coerce.number().int().min(1).default(30),
  RATE_LIMIT_REGISTER_MAX: z.coerce.number().int().min(1).default(5),
  RATE_LIMIT_LOGIN_MAX: z.coerce.number().int().min(1).default(10),
  RATE_LIMIT_EXTERNAL_SEARCH_MAX: z.coerce.number().int().min(1).default(30),
  RATE_LIMIT_UPLOAD_MAX: z.coerce.number().int().min(1).default(10),
  YOUTUBE_API_KEY: z.string().min(1).optional(),
  SPOTIFY_CLIENT_ID: z.string().min(1).optional(),
  SPOTIFY_CLIENT_SECRET: z.string().min(1).optional(),
  UPLOAD_MAX_BYTES: z.coerce.number().int().min(1).max(Number.MAX_SAFE_INTEGER)
    .default(52_428_800),
  UPLOAD_MAX_DURATION_SECONDS: z.coerce.number().int().min(1).max(86_400).default(1_800),
}).superRefine((configuration, context) => {
  if (configuration.NODE_ENV === "test" && !configuration.DATABASE_TEST_URL) {
    context.addIssue({
      code: "custom",
      path: ["DATABASE_TEST_URL"],
      message: "DATABASE_TEST_URL is required in test mode.",
    });
  }
});

export type BackendEnvironment = z.infer<typeof BackendEnvSchema>;
