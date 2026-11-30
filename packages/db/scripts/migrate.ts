import { fileURLToPath } from "node:url";
import { migrate } from "drizzle-orm/mysql2/migrator";
import { createDatabase } from "../src/client";
import { requireDatabaseEnv } from "../src/env";
import { describeDbError, withRetry } from "./retry";

async function main() {
  const env = requireDatabaseEnv();
  const handle = createDatabase(env.DATABASE_URL, env.DATABASE_CA_CERT);
  const migrationsFolder = fileURLToPath(new URL("../drizzle", import.meta.url));

  try {
    await withRetry(() => migrate(handle.db, { migrationsFolder }));
    console.warn("Migrations applied.");
  } finally {
    await handle.close();
  }
}

main().catch((error: unknown) => {
  console.error(`Migration failed: ${describeDbError(error)}`);
  process.exit(1);
});
