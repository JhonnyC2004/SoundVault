import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { config } from "dotenv";

export function loadEnvironment(): void {
  const environmentPath = [
    resolve(process.cwd(), ".env"),
    resolve(process.cwd(), "..", ".env"),
  ].find((candidate) => existsSync(candidate));

  if (environmentPath) {
    config({ path: environmentPath, quiet: true });
  }
}
