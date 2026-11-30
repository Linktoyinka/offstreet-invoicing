import { MemoryStore } from "@offstreet/domain";
import { beforeAll, describe, expect, it } from "vitest";
import { createContext } from "../context";
import { createCaller } from "../root";
import { buildLedgerExport } from "./exports";

let store: MemoryStore;

beforeAll(async () => {
  store = await MemoryStore.withSampleHistory();
});

describe("ledger export", () => {
  it("exports posted and paid invoices issued in the range, one row per ledger code", async () => {
    const result = await buildLedgerExport(store, "qvu-main", "2026-09-01", "2026-09-30");
    expect(result.filename).toBe("QVU-ledger-2026-09-01-to-2026-09-30.csv");
    const lines = result.csv.trimEnd().split("\r\n");
    expect(lines[0]).toBe("Ledger code,Department,Invoice number,Date,Net,GST,Total");
    // Athletics (one code) and Conference and Event Services (two codes), both sent 16 September.
    expect(lines.slice(1).map((l) => l.split(",").slice(0, 3).join(","))).toEqual([
      "1-20410-6120,Athletics,QVU-2026-0001",
      "1-30500-6140,Conference and Event Services,QVU-2026-0002",
      "1-30510-6140,Conference and Event Services,QVU-2026-0002",
    ]);
    for (const line of lines.slice(1)) expect(line).toMatch(/,2026-09-16,\d+\.\d{2},0\.00,\d+\.\d{2}$/);
  });

  it("carries GST for external organisers and totals match the invoices", async () => {
    const { rows } = await buildLedgerExport(store, "qvu-main", "2026-11-01", "2026-11-30");
    const robotics = rows.find((r) => r.department === "Prairie Robotics League")!;
    expect(robotics.gstCents).toBeGreaterThan(0);
    expect(robotics.totalCents).toBe(robotics.netCents + robotics.gstCents);

    const invoices = await store.listInvoices({ organisationId: "qvu-main" }, 1, 100);
    const posted = invoices.rows.filter(
      (i) =>
        (i.status === "sent" || i.status === "paid") &&
        i.issuedOn! >= "2026-11-01" &&
        i.issuedOn! <= "2026-11-30",
    );
    expect(rows.reduce((sum, r) => sum + r.totalCents, 0)).toBe(
      posted.reduce((sum, i) => sum + i.totalCents, 0),
    );
  });

  it("previews counts and totals through the API, and rejects bad ranges", async () => {
    const caller = createCaller(createContext({ reads: store, writes: store }));
    const preview = await caller.exports.ledgerPreview({
      organisationId: "qvu-main",
      from: "2026-09-01",
      to: "2026-10-31",
    });
    expect(preview).toMatchObject({ invoiceCount: 6, filename: "QVU-ledger-2026-09-01-to-2026-10-31.csv" });
    expect(preview.totalCents).toBe(preview.netCents + preview.gstCents);
    await expect(
      caller.exports.ledgerPreview({ organisationId: "qvu-main", from: "2026-10-31", to: "2026-09-01" }),
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
  });

  it("is empty, header only, when nothing was posted", async () => {
    const result = await buildLedgerExport(store, "wrh", "2026-12-01", "2026-12-31");
    expect(result.csv).toBe("Ledger code,Department,Invoice number,Date,Net,GST,Total\r\n");
  });
});
