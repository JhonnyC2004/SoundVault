import "dotenv/config";

import { BackendEnvSchema } from "./env-schema.js";

export const env = BackendEnvSchema.parse(process.env);
