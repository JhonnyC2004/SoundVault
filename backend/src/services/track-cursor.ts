import { Buffer } from "node:buffer";

import { HttpError } from "../errors/http-error.js";
import { TrackCursorSchema, type TrackCursor } from "../validators/tracks-schemas.js";

export function encodeTrackCursor(cursor: TrackCursor): string {
  return Buffer.from(JSON.stringify(cursor)).toString("base64url");
}

export function decodeTrackCursor(cursor: string | undefined): TrackCursor | undefined {
  if (!cursor) {
    return undefined;
  }

  try {
    const decoded = Buffer.from(cursor, "base64url");
    if (decoded.toString("base64url") !== cursor) {
      throw new Error("Non-canonical cursor.");
    }

    const parsed: unknown = JSON.parse(decoded.toString("utf8"));
    const result = TrackCursorSchema.safeParse(parsed);
    if (!result.success) {
      throw new Error("Invalid cursor payload.");
    }
    return result.data;
  } catch {
    throw new HttpError(400, "VALIDATION_ERROR", "Cursor no válido.");
  }
}
