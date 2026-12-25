import { z } from "zod";

export const AuthUserSchema = z.object({
  id: z.string().uuid(),
  email: z.string().email(),
  displayName: z.string(),
}).strict();

export const AuthMeResponseSchema = z.object({
  user: AuthUserSchema,
}).strict();

export type AuthUser = z.infer<typeof AuthUserSchema>;
