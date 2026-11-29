import { Buffer } from "node:buffer";

import { HttpError } from "../errors/http-error.js";
import {
  SearchCursorSchema,
  type SearchCursor as SearchCursorType,
} from "../validators/catalog-schemas.js";

export type SearchCursor = SearchCursorType;

export function encodeSearchCursor(cursor: SearchCursor): string {
  return Buffer.from(JSON.stringify(cursor)).toString("base64url");
}

export function decodeSearchCursor(
  encoded: string | undefined,
  query: string,
  filter: SearchCursor["filter"],
): SearchCursor | undefined {
  if (!encoded) {
    return undefined;
  }

  try {
    const bytes = Buffer.from(encoded, "base64url");
    if (bytes.toString("base64url") !== encoded) {
      throw new Error("Non-canonical cursor.");
    }
    const parsed: unknown = JSON.parse(bytes.toString("utf8"));
    const result = SearchCursorSchema.safeParse(parsed);
    if (!result.success || result.data.q !== query || result.data.filter !== filter) {
      throw new Error("Invalid cursor payload.");
    }
    return result.data;
  } catch {
    throw new HttpError(400, "VALIDATION_ERROR", "Cursor no válido.");
  }
}
