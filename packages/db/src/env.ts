import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { config } from "dotenv";
import { databaseEnvSchema, parseEnv, type DatabaseEnv } from "./env-schema";

/**
 * Scripts and the integration test read settings from the repo root
 * `.env.local` (gitignored). Variables already set in the shell win.
 */
export function loadRootEnv(): void {
  const path = fileURLToPath(new URL("../../../.env.local", import.meta.url));
  if (existsSync(path)) config({ path, quiet: true });
}

/** Loads and validates the database settings for scripts; DATABASE_URL is required here. */
export function requireDatabaseEnv(): DatabaseEnv & { DATABASE_URL: string } {
  loadRootEnv();
  const env = parseEnv(databaseEnvSchema, process.env);
  if (!env.DATABASE_URL) throw new Error("DATABASE_URL is not set. Add it to .env.local at the repo root.");
  return { ...env, DATABASE_URL: env.DATABASE_URL };
}
