import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { config } from "dotenv";

/**
 * Scripts and the integration test read DATABASE_URL from the repo root
 * `.env.local` (gitignored). An already-set environment variable wins.
 */
export function loadRootEnv(): void {
  const path = fileURLToPath(new URL("../../../.env.local", import.meta.url));
  if (existsSync(path)) config({ path, quiet: true });
}

export function requireDatabaseUrl(): string {
  loadRootEnv();
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set. Add it to .env.local at the repo root.");
  return url;
}

/** Optional PEM for a managed service's private CA (see `normalisePem`). */
export function databaseCaCert(): string | undefined {
  return process.env.DATABASE_CA_CERT || undefined;
}
