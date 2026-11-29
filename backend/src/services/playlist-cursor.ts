import { Buffer } from "node:buffer";
import { z } from "zod";

import { HttpError } from "../errors/http-error.js";

const PlaylistCursorSchema = z.object({
  position: z.number().int().nonnegative(),
}).strict();

export interface PlaylistCursor {
  position: number;
}

function decodeCursor(encoded: string | undefined): PlaylistCursor | undefined {
  if (!encoded) {
    return undefined;
  }
  try {
    const decoded: unknown = JSON.parse(
      Buffer.from(encoded, "base64url").toString("utf8"),
    );
    const parsed = PlaylistCursorSchema.safeParse(decoded);
    if (!parsed.success) {
      throw new Error("Invalid cursor.");
    }
    return parsed.data;
  } catch {
    throw new HttpError(400, "VALIDATION_ERROR", "Cursor no válido.");
  }
}

export function decodePlaylistCursor(
  encoded: string | undefined,
): PlaylistCursor | undefined {
  return decodeCursor(encoded);
}

export function encodePlaylistCursor(cursor: PlaylistCursor): string {
  return Buffer.from(JSON.stringify(cursor), "utf8").toString("base64url");
}
