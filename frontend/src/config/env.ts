import { FrontendEnvSchema } from "./env-schema";

export const frontendEnv = FrontendEnvSchema.parse(import.meta.env);
