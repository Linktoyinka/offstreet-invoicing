import { afterEach, describe, expect, it } from "vitest";
import { InvoicingError } from "../invoicing";
import type { InvoicingReads, InvoicingWrites } from "../ports";
import type { PermitRow } from "../read-models";
import { externalCodeWithBillable, NO_EXTERNAL_PERMITS } from "./external-permits";

type Store = InvoicingReads & InvoicingWrites;

/**
 * Behaviour every `InvoicingWrites` implementation must share. Runs against
 * a fresh in-memory store in unit tests and against the seeded MySQL
 * database in the integration test, where every draft it creates is
 * discarded again afterwards, so the demo data is left as it was.
 */
export function describeWritesContract(name: string, getStore: () => Store) {
  const meta = (organisationId: string) => ({
    organisationId,
    actor: "Contract test",
    now: new Date("2026-11-30T16:00:00.000Z"),
  });
  const created: { organisationId: string; invoiceId: number }[] = [];

  async function draft(organisationId: string, permits: PermitRow[], groupBy: "department" | "ledger_code") {
    const result = await getStore().draftInvoices({
      ...meta(organisationId),
      permitIds: permits.map((p) => p.id),
      groupBy,
    });
    for (const invoiceId of result.invoiceIds) created.push({ organisationId, invoiceId });
    return result;
  }

  /** The first `count` billable permits for a reference code. */
  async function billable(organisationId: string, code: string, count: number): Promise<PermitRow[]> {
    const options = await getStore().permitFilterOptions(organisationId);
    const reference = options.referenceCodes.find((r) => r.code === code);
    if (!reference) throw new Error(`No reference code ${code}`);
    const page = await getStore().listPermits(
      { organisationId, referenceCodeId: reference.id, billing: "billable" },
      1,
      count,
    );
    if (page.rows.length < count) throw new Error(`Not enough billable ${code} permits left`);
    return page.rows;
  }

  afterEach(async () => {
    for (const { organisationId, invoiceId } of created.splice(0)) {
      const detail = await getStore().getInvoice(organisationId, invoiceId);
      if (detail?.invoice.status === "draft") {
        await getStore().discardDraft({ ...meta(organisationId), invoiceId });
      }
    }
  });

  describe(`${name}: writes contract`, () => {
    it("drafts one invoice per department, all lines and totals included", async () => {
      const store = getStore();
      const evening = await billable("qvu-mj", "CE-EVENING", 3);
      const contractors = await billable("qvu-mj", "OPS-CONTRACTOR", 2);

      const { invoiceIds } = await draft("qvu-mj", [...evening, ...contractors], "department");
      expect(invoiceIds).toHaveLength(2);

      const [first, second] = await Promise.all(invoiceIds.map((id) => store.getInvoice("qvu-mj", id)));
      // Ordered by department name.
      expect(first!.department.name).toBe("Campus Operations");
      expect(second!.department.name).toBe("Continuing Education");
      expect(second!.lines.map((l) => l.permitId).sort()).toEqual(evening.map((p) => p.id).sort());
      expect(second!.invoice).toMatchObject({
        status: "draft",
        number: null,
        taxRateBps: 0,
        taxCents: 0,
        subtotalCents: evening.reduce((sum, p) => sum + p.amountCents, 0),
        totalCents: evening.reduce((sum, p) => sum + p.amountCents, 0),
      });
      expect(second!.ledgerCode).toBe("1-51030-6115");
      expect(second!.activity).toEqual([
        expect.objectContaining({
          kind: "drafted",
          actor: "Contract test",
          detail: "Drafted from 3 permits",
        }),
      ]);
      // Lines are ordered by service date and carry the plate.
      const days = second!.lines.map((l) => l.serviceDate);
      expect(days).toEqual([...days].sort());
      expect(second!.lines[0]!.plate).toBeTruthy();
    });

    it("marks drafted permits as invoiced so they leave the billable list", async () => {
      const store = getStore();
      const permits = await billable("qvu-mj", "CE-EVENING", 2);
      const { invoiceIds } = await draft("qvu-mj", permits, "department");

      const search = { organisationId: "qvu-mj", search: permits[0]!.confirmationNumber };
      expect((await store.listPermits({ ...search, billing: "billable" }, 1, 5)).total).toBe(0);
      const invoiced = await store.listPermits({ ...search, billing: "invoiced" }, 1, 5);
      expect(invoiced.rows[0]).toMatchObject({
        invoiceId: invoiceIds[0],
        invoiceNumber: `Draft ${invoiceIds[0]}`,
      });

      const list = await store.listInvoices({ organisationId: "qvu-mj", status: "draft" }, 1, 50);
      expect(list.rows.map((r) => r.id)).toContain(invoiceIds[0]);
      expect(list.counts.draft).toBeGreaterThanOrEqual(1);
    });

    it("splits a department with two ledger codes when grouping by ledger code", async () => {
      const delegates = await billable("qvu-main", "CES-DELEGATE", 2);
      const rooms = await billable("qvu-main", "CES-ROOMBOOK", 2);

      const preview = await getStore().previewDrafts(
        "qvu-main",
        [...delegates, ...rooms].map((p) => p.id),
        "department",
      );
      expect(preview.invoices).toHaveLength(1);
      expect(preview.invoices[0]!.ledgerCode).toBeNull();

      const { invoiceIds } = await draft("qvu-main", [...delegates, ...rooms], "ledger_code");
      expect(invoiceIds).toHaveLength(2);
      const details = await Promise.all(invoiceIds.map((id) => getStore().getInvoice("qvu-main", id)));
      expect(details.map((d) => d!.ledgerCode).sort()).toEqual(["1-30500-6140", "1-30510-6140"]);
      expect(details.every((d) => d!.invoice.groupedBy === "ledger_code")).toBe(true);
    });

    it("charges GST to external organisers", async (ctx) => {
      const code = await externalCodeWithBillable(getStore(), "qvu-main", 3);
      if (!code) return ctx.skip(NO_EXTERNAL_PERMITS);
      const permits = await billable("qvu-main", code, 3);
      const { invoiceIds } = await draft("qvu-main", permits, "department");
      const detail = await getStore().getInvoice("qvu-main", invoiceIds[0]!);
      const subtotal = permits.reduce((sum, p) => sum + p.amountCents, 0);
      expect(detail!.department.kind).toBe("external");
      expect(detail!.invoice).toMatchObject({
        taxRateBps: 500,
        subtotalCents: subtotal,
        taxCents: Math.round(subtotal * 0.05),
        totalCents: subtotal + Math.round(subtotal * 0.05),
      });
    });

    it("refuses permits that are already billed, and changes nothing", async () => {
      const store = getStore();
      const [a, b, c] = await billable("qvu-mj", "CE-EVENING", 3);
      await draft("qvu-mj", [a!, b!], "department");

      const attempt = draft("qvu-mj", [b!, c!], "department");
      await expect(attempt).rejects.toBeInstanceOf(InvoicingError);
      await expect(attempt).rejects.toMatchObject({ code: "permits_unavailable", permitIds: [b!.id] });

      const stillBillable = await store.listPermits(
        { organisationId: "qvu-mj", billing: "billable", search: c!.confirmationNumber },
        1,
        1,
      );
      expect(stillBillable.total).toBe(1);
    });

    it("refuses voided permits, other organisations' permits and empty selections", async () => {
      const store = getStore();
      const voided = await store.listPermits({ organisationId: "qvu-mj", billing: "voided" }, 1, 1);
      await expect(draft("qvu-mj", voided.rows, "department")).rejects.toMatchObject({
        code: "permits_unavailable",
      });

      const elsewhere = await billable("wrh", "VOL-SHIFT", 1);
      await expect(draft("qvu-mj", elsewhere, "department")).rejects.toMatchObject({
        code: "permits_unavailable",
      });
      await expect(draft("qvu-mj", [], "department")).rejects.toMatchObject({ code: "nothing_selected" });

      const preview = await store.previewDrafts(
        "qvu-mj",
        [voided.rows[0]!.id, elsewhere[0]!.id],
        "department",
      );
      expect(preview.invoices).toEqual([]);
      expect(preview.unavailable.map((u) => u.reason).sort()).toEqual([
        "belongs to another organisation",
        "voided",
      ]);
    });

    it("removes a line, recalculates totals and frees the permit", async () => {
      const store = getStore();
      const permits = await billable("qvu-mj", "OPS-CONTRACTOR", 3);
      const { invoiceIds } = await draft("qvu-mj", permits, "department");
      const before = (await store.getInvoice("qvu-mj", invoiceIds[0]!))!;
      const line = before.lines[1]!;

      const result = await store.removeDraftLine({
        ...meta("qvu-mj"),
        invoiceId: invoiceIds[0]!,
        lineId: line.id,
      });
      expect(result.remainingLines).toBe(2);

      const after = (await store.getInvoice("qvu-mj", invoiceIds[0]!))!;
      expect(after.lines.map((l) => l.id)).not.toContain(line.id);
      expect(after.invoice.totalCents).toBe(before.invoice.totalCents - line.amountCents);
      expect(after.activity.map((a) => a.kind)).toEqual(["drafted", "line_removed"]);
      const freed = await store.listPermits(
        { organisationId: "qvu-mj", billing: "billable", search: line.confirmationNumber },
        1,
        1,
      );
      expect(freed.total).toBe(1);
    });

    it("discards a draft when its last line is removed", async () => {
      const store = getStore();
      const permits = await billable("qvu-mj", "OPS-CONTRACTOR", 1);
      const { invoiceIds } = await draft("qvu-mj", permits, "department");
      const detail = (await store.getInvoice("qvu-mj", invoiceIds[0]!))!;

      const result = await store.removeDraftLine({
        ...meta("qvu-mj"),
        invoiceId: invoiceIds[0]!,
        lineId: detail.lines[0]!.id,
      });
      expect(result.remainingLines).toBe(0);
      expect(await store.getInvoice("qvu-mj", invoiceIds[0]!)).toBeNull();
    });

    it("discards a draft and frees every permit on it", async () => {
      const store = getStore();
      const permits = await billable("qvu-mj", "CE-EVENING", 2);
      const { invoiceIds } = await draft("qvu-mj", permits, "department");

      await store.discardDraft({ ...meta("qvu-mj"), invoiceId: invoiceIds[0]! });
      expect(await store.getInvoice("qvu-mj", invoiceIds[0]!)).toBeNull();
      const freed = await store.listPermits(
        { organisationId: "qvu-mj", billing: "billable", search: permits[0]!.confirmationNumber },
        1,
        1,
      );
      expect(freed.total).toBe(1);

      await expect(
        store.discardDraft({ ...meta("qvu-mj"), invoiceId: invoiceIds[0]! }),
      ).rejects.toMatchObject({
        code: "invoice_not_found",
      });
      await expect(store.discardDraft({ ...meta("wrh"), invoiceId: 1 })).rejects.toBeInstanceOf(
        InvoicingError,
      );
    });
  });
}
