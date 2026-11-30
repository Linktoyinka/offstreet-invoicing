import { MemoryStore } from "@offstreet/domain";
import { PDFDocument } from "pdf-lib";
import { describe, expect, it } from "vitest";
import { renderInvoicePdf } from "./invoice-pdf";

const meta = { organisationId: "qvu-main", actor: "Test", now: new Date("2026-11-30T16:00:00Z") };

async function draftedInvoice(store: MemoryStore, department: string, from: string, to: string) {
  const options = await store.permitFilterOptions("qvu-main");
  const dept = options.departments.find((d) => d.name === department)!;
  const permits = await store.matchingPermits(
    { organisationId: "qvu-main", departmentId: dept.id, from, to, billing: "billable" },
    2_000,
  );
  const { invoiceIds } = await store.draftInvoices({
    ...meta,
    permitIds: permits.map((p) => p.id),
    groupBy: "department",
  });
  return invoiceIds[0]!;
}

describe("renderInvoicePdf", () => {
  it("renders a one-page PDF for a short invoice, titled with its number", async () => {
    const store = MemoryStore.withSampleData();
    const id = await draftedInvoice(store, "Alumni and Advancement", "2026-10-01", "2026-10-15");
    const { number } = await store.sendInvoice({ ...meta, invoiceId: id });

    const bytes = await renderInvoicePdf((await store.getInvoice("qvu-main", id))!);
    expect(Buffer.from(bytes.slice(0, 5)).toString()).toBe("%PDF-");

    const pdf = await PDFDocument.load(bytes);
    expect(pdf.getPageCount()).toBe(1);
    expect(pdf.getTitle()).toBe(`Invoice ${number}`);
    expect(pdf.getPage(0).getSize()).toEqual({ width: 612, height: 792 });
  });

  it("paginates long invoices", async () => {
    const store = MemoryStore.withSampleData();
    const id = await draftedInvoice(store, "Admissions and Recruitment", "2026-09-01", "2026-11-30");
    const detail = (await store.getInvoice("qvu-main", id))!;
    expect(detail.lines.length).toBeGreaterThan(300);

    const pdf = await PDFDocument.load(await renderInvoicePdf(detail));
    // About 40 rows fit on a page.
    expect(pdf.getPageCount()).toBeGreaterThanOrEqual(Math.ceil(detail.lines.length / 45));
    expect(pdf.getTitle()).toBe(`Invoice Draft ${id}`);
  });
});
