import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { spawnSync } from "node:child_process";
import { config } from "dotenv";

const environmentPath = [
  resolve(process.cwd(), ".env"),
  resolve(process.cwd(), "..", ".env"),
].find((candidate) => existsSync(candidate));

if (environmentPath) {
  config({ path: environmentPath, quiet: true });
}

if (!process.env.DATABASE_TEST_URL) {
  throw new Error("DATABASE_TEST_URL is required to run backend tests.");
}

process.env.NODE_ENV = "test";
process.env.DATABASE_URL = process.env.DATABASE_TEST_URL;

const commands = [
  [
    resolve(process.cwd(), "..", "node_modules", "prisma", "build", "index.js"),
    ["generate"],
  ],
  [
    resolve(process.cwd(), "..", "node_modules", "prisma", "build", "index.js"),
    ["migrate", "deploy"],
  ],
  [
    resolve(process.cwd(), "..", "node_modules", "vitest", "vitest.mjs"),
    ["run"],
  ],
];

for (const [commandPath, arguments_] of commands) {
  const result = spawnSync(process.execPath, [commandPath, ...arguments_], {
    env: process.env,
    stdio: "inherit",
  });

  if (result.error) {
    throw result.error;
  }
  if (result.status !== 0) {
    process.exitCode = result.status ?? 1;
    break;
  }
}
