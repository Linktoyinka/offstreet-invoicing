import { afterEach, describe, expect, it } from "vitest";
import { isPayToken } from "../card-payment";
import type { InvoicingReads, InvoicingWrites } from "../ports";
import { externalCodeWithBillable, NO_EXTERNAL_PERMITS } from "./external-permits";
import type { LifecycleContractOptions } from "./lifecycle-contract";

type Store = InvoicingReads & InvoicingWrites;

const NOW = new Date("2026-11-30T17:00:00.000Z");

/** Card payment by external organisers, identical for every store. */
export function describeCardPaymentContract(
  name: string,
  getStore: () => Store,
  options: LifecycleContractOptions = {},
) {
  const created: { organisationId: string; invoiceId: number }[] = [];
  const meta = (organisationId: string) => ({ organisationId, actor: "Card test", now: NOW });

  async function sendFor(organisationId: string, code: string, count = 2) {
    const store = getStore();
    const opts = await store.permitFilterOptions(organisationId);
    const reference = opts.referenceCodes.find((r) => r.code === code)!;
    const page = await store.listPermits(
      { organisationId, referenceCodeId: reference.id, billing: "billable" },
      1,
      count,
    );
    const { invoiceIds } = await store.draftInvoices({
      ...meta(organisationId),
      permitIds: page.rows.map((r) => r.id),
      groupBy: "department",
    });
    const invoiceId = invoiceIds[0]!;
    created.push({ organisationId, invoiceId });
    await store.sendInvoice({
      ...meta(organisationId),
      invoiceId,
      payLinkBase: "https://invoicing.example.test",
    });
    return (await store.getInvoice(organisationId, invoiceId))!;
  }

  async function externalCode(ctx: { skip: (note?: string) => never }): Promise<string> {
    const code = await externalCodeWithBillable(getStore(), "qvu-main", 4);
    return code ?? ctx.skip(NO_EXTERNAL_PERMITS);
  }

  afterEach(async () => {
    const byOrg = new Map<string, number[]>();
    for (const c of created.splice(0))
      byOrg.set(c.organisationId, [...(byOrg.get(c.organisationId) ?? []), c.invoiceId]);
    if (options.purge) for (const [org, ids] of byOrg) await options.purge(org, ids);
  });

  describe(`${name}: card payment contract`, () => {
    it("gives sent invoices to external organisers an unguessable pay link, and puts it in the email", async (ctx) => {
      const detail = await sendFor("qvu-main", await externalCode(ctx));
      expect(detail.department.kind).toBe("external");
      expect(isPayToken(detail.invoice.payToken!)).toBe(true);
      expect(detail.emails[0]!.body).toContain(
        `Pay by card: https://invoicing.example.test/pay/${detail.invoice.payToken}`,
      );

      const byToken = await getStore().getInvoiceByPayToken(detail.invoice.payToken!);
      expect(byToken?.invoice.id).toBe(detail.invoice.id);
      expect(await getStore().getInvoiceByPayToken("x".repeat(43))).toBeNull();
    });

    it("gives internal departments no pay link", async () => {
      const detail = await sendFor("qvu-mj", "OPS-CONTRACTOR");
      expect(detail.invoice.payToken).toBeNull();
      expect(detail.emails[0]!.body).not.toContain("Pay by card");
    });

    it("records a card payment once, even when it is reported twice", async (ctx) => {
      const store = getStore();
      const detail = await sendFor("qvu-main", await externalCode(ctx));
      const payment = {
        reference: "pi_test_contract_0001",
        amountCents: detail.invoice.totalCents,
        currency: "cad",
        paidAt: NOW,
      };
      const command = { payToken: detail.invoice.payToken!, payment, actor: "Stripe Checkout", now: NOW };

      expect(await store.recordCardPayment(command)).toEqual({
        invoiceId: detail.invoice.id,
        outcome: "paid",
      });
      expect(await store.recordCardPayment(command)).toEqual({
        invoiceId: detail.invoice.id,
        outcome: "already_paid",
      });

      const after = (await store.getInvoice("qvu-main", detail.invoice.id))!;
      expect(after.invoice).toMatchObject({ status: "paid", paymentReference: "pi_test_contract_0001" });
      expect(after.activity.filter((a) => a.kind === "paid")).toHaveLength(1);
      expect(after.activity.at(-1)).toMatchObject({
        actor: "Stripe Checkout",
        detail: "Paid by card, ref. pi_test_contract_0001",
      });

      await expect(
        store.recordCardPayment({ ...command, payment: { ...payment, reference: "pi_other" } }),
      ).rejects.toMatchObject({ code: "invalid_status" });
    });

    it("refuses a payment that does not match the total or currency, and unknown tokens", async (ctx) => {
      const store = getStore();
      const detail = await sendFor("qvu-main", await externalCode(ctx));
      const base = {
        payToken: detail.invoice.payToken!,
        actor: "Stripe Checkout",
        now: NOW,
        payment: { reference: "pi_x", amountCents: detail.invoice.totalCents, currency: "cad", paidAt: NOW },
      };
      await expect(
        store.recordCardPayment({
          ...base,
          payment: { ...base.payment, amountCents: detail.invoice.totalCents - 1 },
        }),
      ).rejects.toMatchObject({ code: "invalid_input" });
      await expect(
        store.recordCardPayment({ ...base, payment: { ...base.payment, currency: "usd" } }),
      ).rejects.toMatchObject({ code: "invalid_input" });
      await expect(store.recordCardPayment({ ...base, payToken: "y".repeat(43) })).rejects.toMatchObject({
        code: "invoice_not_found",
      });
      expect((await store.getInvoice("qvu-main", detail.invoice.id))!.invoice.status).toBe("sent");
    });

    it("refuses card payment of a voided invoice", async (ctx) => {
      const store = getStore();
      const detail = await sendFor("qvu-main", await externalCode(ctx));
      await store.voidInvoice({ ...meta("qvu-main"), invoiceId: detail.invoice.id, reason: "Duplicate" });
      await expect(
        store.recordCardPayment({
          payToken: detail.invoice.payToken!,
          actor: "Stripe Checkout",
          now: NOW,
          payment: {
            reference: "pi_y",
            amountCents: detail.invoice.totalCents,
            currency: "cad",
            paidAt: NOW,
          },
        }),
      ).rejects.toMatchObject({ code: "invalid_status" });
    });
  });
}
