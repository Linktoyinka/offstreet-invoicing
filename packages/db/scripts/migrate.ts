import { fileURLToPath } from "node:url";
import { migrate } from "drizzle-orm/mysql2/migrator";
import { createDatabase } from "../src/client";
import { requireDatabaseUrl } from "../src/env";
import { withRetry } from "./retry";

async function main() {
  const handle = createDatabase(requireDatabaseUrl());
  const migrationsFolder = fileURLToPath(new URL("../drizzle", import.meta.url));

  try {
    await withRetry(() => migrate(handle.db, { migrationsFolder }));
    console.warn("Migrations applied.");
  } finally {
    await handle.close();
  }
}

main().catch((error: unknown) => {
  console.error("Migration failed:", error instanceof Error ? error.message : error);
  process.exit(1);
});
