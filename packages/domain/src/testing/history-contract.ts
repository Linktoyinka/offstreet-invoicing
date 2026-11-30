import { describe, expect, it } from "vitest";
import { buildAgingReport } from "../aging";
import type { InvoicingReads } from "../ports";

/**
 * What the sample invoicing history must look like in any store that holds
 * it: the in-memory store from `withSampleHistory()` and MySQL after
 * `db:seed`. Pins numbering, statuses, dates and the aging the demo shows.
 */
export function describeHistoryContract(name: string, getReads: () => InvoicingReads) {
  describe(`${name}: sample history contract`, () => {
    it("numbers the main campus invoices in the order they were sent", async () => {
      const page = await getReads().listInvoices({ organisationId: "qvu-main" }, 1, 100);
      const issued = page.rows
        .filter((r) => r.number !== null)
        .sort((a, b) => a.number!.localeCompare(b.number!))
        .map((r) => [r.number, r.departmentName, r.status, r.issuedOn]);
      expect(issued.slice(0, 7)).toEqual([
        ["QVU-2026-0001", "Athletics", "paid", "2026-09-16"],
        ["QVU-2026-0002", "Conference and Event Services", "sent", "2026-09-16"],
        ["QVU-2026-0003", "Admissions and Recruitment", "paid", "2026-10-02"],
        ["QVU-2026-0004", "Facilities Management", "sent", "2026-10-02"],
        ["QVU-2026-0005", "Faculty of Engineering and Applied Science", "paid", "2026-10-02"],
        ["QVU-2026-0006", "Alumni and Advancement", "sent", "2026-10-02"],
        ["QVU-2026-0007", "Prairie Robotics League", "paid", "2026-11-16"],
      ]);
    });

    it("ages the open invoices as the demo expects on 30 November 2026", async () => {
      const open = await getReads().listOpenInvoices("qvu-main");
      expect(open.map((i) => [i.number, i.dueOn])).toEqual([
        ["QVU-2026-0002", "2026-10-16"],
        ["QVU-2026-0004", "2026-11-01"],
        ["QVU-2026-0006", "2026-11-01"],
      ]);
      const report = buildAgingReport(open, "2026-11-30");
      expect(report.overdue.map((i) => [i.number, i.daysOverdue])).toEqual([
        ["QVU-2026-0002", 45],
        ...report.overdue.slice(1).map((i) => [i.number, 29]),
      ]);
      expect(report.totals.d31_60).toBe(open[0]!.totalCents);
      expect(report.totals.current).toBe(0);
    });

    it("uses each organisation's own terms and keeps organisations apart", async () => {
      const hospital = await getReads().listOpenInvoices("wrh");
      expect(hospital.map((i) => [i.number, i.departmentName, i.issuedOn, i.dueOn])).toEqual([
        ["WRH-2026-0001", "Oncology Day Clinic", "2026-10-01", "2026-11-15"],
      ]);
      const mooseJaw = await getReads().listOpenInvoices("qvu-mj");
      expect(mooseJaw.map((i) => i.number)).toEqual(["QVM-2026-0001"]);
    });

    it("charges GST on the external organiser's invoice and records payment", async () => {
      const page = await getReads().listInvoices({ organisationId: "qvu-main", status: "paid" }, 1, 50);
      const robotics = page.rows.find((r) => r.departmentName === "Prairie Robotics League")!;
      const detail = (await getReads().getInvoice("qvu-main", robotics.id))!;
      expect(detail.invoice).toMatchObject({ taxRateBps: 500, paymentReference: "EFT 0047719" });
      expect(detail.invoice.taxCents).toBe(Math.round(detail.invoice.subtotalCents * 0.05));
      expect(detail.activity.map((a) => a.kind)).toEqual(["drafted", "sent", "paid"]);
      expect(detail.emails).toHaveLength(1);
    });

    it("lists posted invoices for the ledger export, nets adding up to each subtotal", async () => {
      const reads = getReads();
      const september = await reads.listPostedInvoices("qvu-main", "2026-09-01", "2026-09-30");
      expect(september.map((i) => i.number).sort()).toEqual(["QVU-2026-0001", "QVU-2026-0002"]);
      const ces = september.find((i) => i.number === "QVU-2026-0002")!;
      expect(ces.byLedger.map((l) => l.ledgerCode).sort()).toEqual(["1-30500-6140", "1-30510-6140"]);
      const detail = (await reads.getInvoice("qvu-main", ces.id))!;
      expect(ces.byLedger.reduce((sum, l) => sum + l.netCents, 0)).toBe(detail.invoice.subtotalCents);

      const autumn = await reads.listPostedInvoices("qvu-main", "2026-09-01", "2026-11-30");
      expect(autumn.length).toBeGreaterThanOrEqual(7);
      expect(await reads.listPostedInvoices("wrh", "2026-12-01", "2026-12-31")).toEqual([]);
    });
  });
}
