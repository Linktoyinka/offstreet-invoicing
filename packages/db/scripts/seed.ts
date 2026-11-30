import { applySampleHistory, buildSampleData } from "@offstreet/domain";
import { sql } from "drizzle-orm";
import type { MySqlTable } from "drizzle-orm/mysql-core";
import { createDatabase, type Database } from "../src/client";
import { requireDatabaseEnv } from "../src/env";
import { MysqlStore } from "../src/mysql-store";
import * as schema from "../src/schema";
import { describeDbError, withRetry } from "./retry";

/**
 * Replaces everything in the database with the sample dataset. Tables are
 * emptied child-first and filled parent-first inside one transaction, so a
 * failed seed leaves the previous data in place. The sample invoicing
 * history is then replayed on top.
 */
const CHUNK = 400;

async function insertInChunks<T extends MySqlTable>(db: Database, table: T, rows: T["$inferInsert"][]) {
  for (let i = 0; i < rows.length; i += CHUNK) {
    await db.insert(table).values(rows.slice(i, i + CHUNK));
  }
}

async function seed(db: Database) {
  const data = buildSampleData();

  await db.transaction(async (tx) => {
    // DELETE rather than TRUNCATE: TRUNCATE commits implicitly in MySQL.
    for (const table of [
      schema.emailOutbox,
      schema.invoiceActivity,
      schema.invoiceLines,
      schema.invoiceNumberSequences,
      schema.invoices,
      schema.permits,
      schema.events,
      schema.referenceCodes,
      schema.ledgerCodes,
      schema.departments,
      schema.organisations,
    ]) {
      await tx.delete(table);
    }

    await insertInChunks(tx, schema.organisations, data.organisations);
    await insertInChunks(tx, schema.departments, data.departments);
    await insertInChunks(tx, schema.ledgerCodes, data.ledgerCodes);
    await insertInChunks(tx, schema.referenceCodes, data.referenceCodes);
    await insertInChunks(tx, schema.events, data.events);
    await insertInChunks(tx, schema.permits, data.permits);
  });

  // Then the invoicing history, through the same commands the app uses, so
  // numbers, dates, emails and activity are exactly what the app produces.
  const invoices = await applySampleHistory(new MysqlStore(db));

  const [counts] = await db.execute(sql`
    select
      (select count(*) from organisations) as organisations,
      (select count(*) from departments) as departments,
      (select count(*) from reference_codes) as referenceCodes,
      (select count(*) from events) as events,
      (select count(*) from permits) as permits
  `);
  return { ...(counts as unknown as Record<string, unknown>[])[0], invoices: invoices.length };
}

async function main() {
  const env = requireDatabaseEnv();
  const handle = createDatabase(env.DATABASE_URL, env.DATABASE_CA_CERT);
  try {
    const counts = await withRetry(() => seed(handle.db));
    console.warn("Seeded:", JSON.stringify(counts));
  } finally {
    await handle.close();
  }
}

main().catch((error: unknown) => {
  console.error(`Seed failed: ${describeDbError(error)}`);
  process.exit(1);
});
