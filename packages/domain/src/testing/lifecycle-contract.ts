import { afterEach, describe, expect, it } from "vitest";
import type { InvoicingReads, InvoicingWrites } from "../ports";

type Store = InvoicingReads & InvoicingWrites;

export interface LifecycleContractOptions {
  /**
   * Removes sent, paid or void invoices a test created, and rewinds the
   * number sequence, so a shared database is left as it was. Only test code
   * may do this: the app itself never deletes an issued invoice.
   */
  purge?: (organisationId: string, invoiceIds: number[]) => Promise<void>;
}

const ORG = "qvu-mj";
const NOW = new Date("2026-11-30T16:00:00.000Z"); // 10:00 in Regina

/** Send, pay and void, identical for every `InvoicingWrites` implementation. */
export function describeLifecycleContract(
  name: string,
  getStore: () => Store,
  options: LifecycleContractOptions = {},
) {
  const meta = { organisationId: ORG, actor: "Lifecycle test", now: NOW };
  const created: number[] = [];

  async function draftOne(count = 2): Promise<number> {
    const store = getStore();
    const options = await store.permitFilterOptions(ORG);
    const code = options.referenceCodes.find((r) => r.code === "OPS-CONTRACTOR")!;
    const page = await store.listPermits(
      { organisationId: ORG, referenceCodeId: code.id, billing: "billable" },
      1,
      count,
    );
    const { invoiceIds } = await store.draftInvoices({
      ...meta,
      permitIds: page.rows.map((r) => r.id),
      groupBy: "department",
    });
    created.push(invoiceIds[0]!);
    return invoiceIds[0]!;
  }

  afterEach(async () => {
    const ids = created.splice(0);
    const issued: number[] = [];
    for (const invoiceId of ids) {
      const detail = await getStore().getInvoice(ORG, invoiceId);
      if (!detail) continue;
      if (detail.invoice.status === "draft") await getStore().discardDraft({ ...meta, invoiceId });
      else issued.push(invoiceId);
    }
    if (issued.length && options.purge) await options.purge(ORG, issued);
  });

  describe(`${name}: invoice lifecycle contract`, () => {
    it("sends a draft: next number, issue and due dates, email to the billing contact", async () => {
      const store = getStore();
      const first = await draftOne();
      const second = await draftOne();

      const a = await store.sendInvoice({ ...meta, invoiceId: first });
      const b = await store.sendInvoice({ ...meta, invoiceId: second, to: "  ap.desk@qvu.example.ca " });

      expect(a.number).toMatch(/^QVM-2026-\d{4}$/);
      expect(Number(b.number.slice(-4))).toBe(Number(a.number.slice(-4)) + 1);

      const detail = (await store.getInvoice(ORG, first))!;
      expect(detail.invoice).toMatchObject({
        status: "sent",
        number: a.number,
        issuedOn: "2026-11-30",
        dueOn: "2026-12-30",
        sentTo: "ops.mj@qvu.example.ca",
      });
      expect(detail.emails).toHaveLength(1);
      expect(detail.emails[0]!.subject).toContain(a.number);
      expect(detail.emails[0]!.body).toContain("Due: 2026-12-30");
      expect(detail.activity.map((x) => x.kind)).toEqual(["drafted", "sent"]);
      expect((await store.getInvoice(ORG, second))!.invoice.sentTo).toBe("ap.desk@qvu.example.ca");
    });

    it("refuses to send twice or to a bad address, and freezes sent invoices", async () => {
      const store = getStore();
      const id = await draftOne();
      await expect(store.sendInvoice({ ...meta, invoiceId: id, to: "not-an-email" })).rejects.toMatchObject({
        code: "invalid_input",
      });
      await store.sendInvoice({ ...meta, invoiceId: id });
      await expect(store.sendInvoice({ ...meta, invoiceId: id })).rejects.toMatchObject({
        code: "invalid_status",
      });

      const line = (await store.getInvoice(ORG, id))!.lines[0]!;
      await expect(store.removeDraftLine({ ...meta, invoiceId: id, lineId: line.id })).rejects.toMatchObject({
        code: "not_a_draft",
      });
      await expect(store.discardDraft({ ...meta, invoiceId: id })).rejects.toMatchObject({
        code: "not_a_draft",
      });
    });

    it("marks a sent invoice paid with a date and reference, once", async () => {
      const store = getStore();
      const id = await draftOne();
      await expect(
        store.markInvoicePaid({ ...meta, invoiceId: id, paidOn: "2026-11-30", reference: "JE-1" }),
      ).rejects.toMatchObject({ code: "invalid_status" });

      await store.sendInvoice({ ...meta, invoiceId: id });
      await expect(
        store.markInvoicePaid({ ...meta, invoiceId: id, paidOn: "2026-11-29", reference: "JE-1" }),
      ).rejects.toMatchObject({ code: "invalid_input" });
      await expect(
        store.markInvoicePaid({ ...meta, invoiceId: id, paidOn: "2026-12-01", reference: "JE-1" }),
      ).rejects.toMatchObject({ code: "invalid_input" });
      await expect(
        store.markInvoicePaid({ ...meta, invoiceId: id, paidOn: "2026-11-30", reference: "   " }),
      ).rejects.toMatchObject({ code: "invalid_input" });

      await store.markInvoicePaid({
        ...meta,
        invoiceId: id,
        paidOn: "2026-11-30",
        reference: " JE-2026-04418 ",
      });
      const detail = (await store.getInvoice(ORG, id))!;
      expect(detail.invoice).toMatchObject({ status: "paid", paymentReference: "JE-2026-04418" });
      expect(detail.invoice.paidAt?.toISOString()).toBe("2026-11-30T06:00:00.000Z");
      expect(detail.activity.at(-1)).toMatchObject({
        kind: "paid",
        detail: "Paid 2026-11-30, ref. JE-2026-04418",
      });

      await expect(
        store.markInvoicePaid({ ...meta, invoiceId: id, paidOn: "2026-11-30", reference: "again" }),
      ).rejects.toMatchObject({ code: "invalid_status" });
      await expect(store.voidInvoice({ ...meta, invoiceId: id, reason: "late" })).rejects.toMatchObject({
        code: "invalid_status",
      });
    });

    it("voids a sent invoice: keeps its number and frees its permits to bill again", async () => {
      const store = getStore();
      const id = await draftOne();
      await expect(
        store.voidInvoice({ ...meta, invoiceId: id, reason: "Wrong department" }),
      ).rejects.toMatchObject({
        code: "invalid_status",
      });
      const { number } = await store.sendInvoice({ ...meta, invoiceId: id });
      await expect(store.voidInvoice({ ...meta, invoiceId: id, reason: "" })).rejects.toMatchObject({
        code: "invalid_input",
      });

      await store.voidInvoice({ ...meta, invoiceId: id, reason: "Billed to the wrong department" });
      const detail = (await store.getInvoice(ORG, id))!;
      expect(detail.invoice).toMatchObject({
        status: "void",
        number,
        voidReason: "Billed to the wrong department",
      });

      const permit = detail.lines[0]!;
      const freed = await store.listPermits(
        { organisationId: ORG, billing: "billable", search: permit.confirmationNumber },
        1,
        1,
      );
      expect(freed.total).toBe(1);
    });

    it("returns invoice_not_found for another organisation", async () => {
      const id = await draftOne(1);
      await expect(
        getStore().sendInvoice({ ...meta, organisationId: "wrh", invoiceId: id }),
      ).rejects.toMatchObject({
        code: "invoice_not_found",
      });
    });
  });
}
