import { parseDatabaseUrl } from "./src/connection";
import { requireDatabaseUrl } from "./src/env";
import { defineConfig } from "drizzle-kit";

// Only commands that talk to the database (migrate, studio) need the URL.
// `generate` works from the schema alone, so it must not fail without one.
const url = process.env.DRIZZLE_OFFLINE ? null : safeUrl();

function safeUrl(): string | null {
  try {
    return requireDatabaseUrl();
  } catch {
    return null;
  }
}

export default defineConfig({
  dialect: "mysql",
  schema: "./src/schema.ts",
  out: "./drizzle",
  strict: true,
  verbose: true,
  ...(url ? { dbCredentials: parseDatabaseUrl(url) } : {}),
});
