import { sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDatabase, type DatabaseHandle } from "./client";
import { MysqlStore } from "./mysql-store";

const url = process.env.DATABASE_URL;

describe.skipIf(!url)("MySQL (integration)", () => {
  let handle: DatabaseHandle;

  beforeAll(() => {
    handle = createDatabase(url!, process.env.DATABASE_CA_CERT || undefined);
  });

  afterAll(async () => {
    await handle?.close();
  });

  it("answers a ping over TLS", async () => {
    await expect(new MysqlStore(handle.db).ping()).resolves.toBeUndefined();
    const [rows] = await handle.pool.query("SHOW STATUS LIKE 'Ssl_cipher'");
    const cipher = (rows as Array<{ Value: string }>)[0]?.Value;
    expect(cipher).toBeTruthy();
  });

  it("has every table from the migrations", async () => {
    const result = await handle.db.execute(
      sql`select table_name as name from information_schema.tables where table_schema = database()`,
    );
    const names = (result[0] as unknown as Array<{ name: string }>).map((r) => r.name);
    for (const table of [
      "organisations",
      "departments",
      "ledger_codes",
      "reference_codes",
      "events",
      "permits",
      "invoices",
      "invoice_lines",
      "invoice_number_sequences",
      "invoice_activity",
    ]) {
      expect(names).toContain(table);
    }
  });
});
