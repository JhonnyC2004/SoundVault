import { BackendEnvSchema } from "./env-schema.js";
import { loadEnvironment } from "./load-env.js";

loadEnvironment();
export const env = BackendEnvSchema.parse(process.env);
