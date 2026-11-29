import { PrismaClient } from "@prisma/client";

import { env } from "../config/env.js";

function getDatabaseUrl(): string {
  if (env.NODE_ENV === "test") {
    if (!env.DATABASE_TEST_URL) {
      throw new Error("DATABASE_TEST_URL is required in test mode.");
    }
    return env.DATABASE_TEST_URL;
  }
  return env.DATABASE_URL;
}

export const prisma = new PrismaClient({
  datasources: {
    db: {
      url: getDatabaseUrl(),
    },
  },
});
