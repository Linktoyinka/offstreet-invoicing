import { buildSampleData, InvoicingError } from "@offstreet/domain";
import {
  describeCardPaymentContract,
  describeHistoryContract,
  describeLifecycleContract,
  describeReadsContract,
  describeWritesContract,
} from "@offstreet/domain/testing";
import { purgeIssuedInvoicesForTests } from "./test-purge";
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
      "email_outbox",
    ]) {
      expect(names).toContain(table);
    }
  });

  // Run `npm run db:seed -w @offstreet/db` first.
  it("holds exactly the sample dataset after seeding", async () => {
    const data = buildSampleData();
    const [rows] = await handle.pool.query(
      "select count(*) as permits, coalesce(sum(amount_cents), 0) as cents from permits",
    );
    const { permits, cents } = (rows as Array<{ permits: number; cents: string }>)[0]!;

    expect(Number(permits)).toBe(data.permits.length);
    expect(Number(cents)).toBe(data.permits.reduce((sum, p) => sum + p.amountCents, 0));
  });
});

// The same behaviour the in-memory store is held to. Needs `db:seed` first.
describe.skipIf(!url)("MysqlStore", () => {
  let handle: DatabaseHandle;
  let store: MysqlStore;

  beforeAll(() => {
    handle = createDatabase(url!, process.env.DATABASE_CA_CERT || undefined);
    store = new MysqlStore(handle.db);
  });

  afterAll(async () => {
    await handle?.close();
  });

  describeReadsContract("MysqlStore", () => store);
  describeHistoryContract("MysqlStore", () => store);
  describeWritesContract("MysqlStore", () => store);
  describeCardPaymentContract("MysqlStore", () => store, {
    purge: (organisationId, invoiceIds) => purgeIssuedInvoicesForTests(handle.db, organisationId, invoiceIds),
  });
  describeLifecycleContract("MysqlStore", () => store, {
    purge: (organisationId, invoiceIds) => purgeIssuedInvoicesForTests(handle.db, organisationId, invoiceIds),
  });

  it("gives two invoices sent at the same moment consecutive, distinct numbers", async () => {
    const options = await store.permitFilterOptions("qvu-mj");
    const code = options.referenceCodes.find((r) => r.code === "CE-EVENING")!;
    const page = await store.listPermits(
      { organisationId: "qvu-mj", referenceCodeId: code.id, billing: "billable" },
      1,
      2,
    );
    const meta = { organisationId: "qvu-mj", actor: "Race test", now: new Date() };
    const drafts = await Promise.all(
      page.rows.map((row) => store.draftInvoices({ ...meta, permitIds: [row.id], groupBy: "department" })),
    );
    const ids = drafts.map((d) => d.invoiceIds[0]!);
    try {
      const sent = await Promise.all(ids.map((invoiceId) => store.sendInvoice({ ...meta, invoiceId })));
      const sequence = sent.map((s) => Number(s.number.slice(-4))).sort((a, b) => a - b);
      expect(sequence[1]).toBe(sequence[0]! + 1);
    } finally {
      await purgeIssuedInvoicesForTests(handle.db, "qvu-mj", ids);
    }
  });

  it("lets only one of two concurrent drafts bill the same permits", async () => {
    const options = await store.permitFilterOptions("qvu-mj");
    const code = options.referenceCodes.find((r) => r.code === "CE-EVENING")!;
    const page = await store.listPermits(
      { organisationId: "qvu-mj", referenceCodeId: code.id, billing: "billable" },
      1,
      4,
    );
    const ids = page.rows.map((r) => r.id);
    const meta = { organisationId: "qvu-mj", actor: "Race test", now: new Date() };

    // Two people draft overlapping selections at the same moment.
    const results = await Promise.allSettled([
      store.draftInvoices({ ...meta, permitIds: ids.slice(0, 3), groupBy: "department" }),
      store.draftInvoices({ ...meta, permitIds: ids.slice(1, 4), groupBy: "department" }),
    ]);

    const won = results.filter((r) => r.status === "fulfilled");
    const lost = results.filter((r) => r.status === "rejected");
    expect(won).toHaveLength(1);
    expect(lost).toHaveLength(1);
    expect((lost[0] as PromiseRejectedResult).reason).toBeInstanceOf(InvoicingError);
    expect((lost[0] as PromiseRejectedResult).reason).toMatchObject({ code: "permits_unavailable" });

    for (const invoiceId of (won[0] as PromiseFulfilledResult<{ invoiceIds: number[] }>).value.invoiceIds) {
      await store.discardDraft({ ...meta, invoiceId });
    }
  });
});
