import { z } from "zod";

export const FrontendEnvSchema = z.object({
  VITE_API_BASE_URL: z.string().url(),
});
