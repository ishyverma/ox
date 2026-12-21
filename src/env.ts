/**
 * Reads .env from the folder ox is started in, so settings work without a flag.
 * Imported first: some modules read the environment as they load. A variable
 * already set outside the file wins. Tests bring their own settings.
 */
import { existsSync } from "node:fs";

export function loadEnv(path = ".env"): boolean {
  if (!existsSync(path)) return false;
  process.loadEnvFile(path);
  return true;
}

if (!process.env.VITEST) loadEnv();
