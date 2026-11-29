import { defineConfig, env } from "prisma/config";
import { loadEnvironment } from "./src/config/load-env.js";

loadEnvironment();

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
    seed: "node dist/prisma/seed.js",
  },
  datasource: {
    url: env("DATABASE_URL"),
  },
});
