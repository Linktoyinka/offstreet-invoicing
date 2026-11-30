import { defineConfig } from "drizzle-kit";
import { parseDatabaseUrl } from "./src/connection";
import { requireDatabaseEnv } from "./src/env";

// Only commands that talk to the database (studio, push) need credentials.
// `generate` works from the schema alone, so it must not fail without them.
function credentials() {
  if (process.env.DRIZZLE_OFFLINE) return null;
  try {
    const env = requireDatabaseEnv();
    return parseDatabaseUrl(env.DATABASE_URL, env.DATABASE_CA_CERT);
  } catch {
    return null;
  }
}

const dbCredentials = credentials();

export default defineConfig({
  dialect: "mysql",
  schema: "./src/schema.ts",
  out: "./drizzle",
  strict: true,
  verbose: true,
  ...(dbCredentials ? { dbCredentials } : {}),
});
