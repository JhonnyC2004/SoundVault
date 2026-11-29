import { Buffer } from "node:buffer";
import { z } from "zod";

import { HttpError } from "../errors/http-error.js";

const HistoryCursorSchema = z.object({
  id: z.string().uuid(),
  playedAt: z.string().datetime(),
}).strict();

export type HistoryCursor = z.infer<typeof HistoryCursorSchema>;

export function encodeHistoryCursor(cursor: HistoryCursor): string {
  return Buffer.from(JSON.stringify(cursor)).toString("base64url");
}

export function decodeHistoryCursor(encoded: string | undefined): HistoryCursor | undefined {
  if (!encoded) {
    return undefined;
  }
  try {
    const bytes = Buffer.from(encoded, "base64url");
    if (bytes.toString("base64url") !== encoded) {
      throw new Error("Non-canonical cursor.");
    }
    const parsed: unknown = JSON.parse(bytes.toString("utf8"));
    const result = HistoryCursorSchema.safeParse(parsed);
    if (!result.success) {
      throw new Error("Invalid cursor.");
    }
    return result.data;
  } catch {
    throw new HttpError(400, "VALIDATION_ERROR", "Cursor no válido.");
  }
}
