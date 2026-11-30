import { isPayToken, payUrl, type InvoiceDetail } from "@offstreet/domain";
import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { paymentProcedure, router } from "../trpc";
import { SessionMismatchError, settleCheckout } from "./settle";

const token = z.string().refine(isPayToken, "Invalid payment link");

/**
 * What the public pay page may show. No plates, no permit lines: guests'
 * vehicles are not the organiser's business, only the totals are.
 */
function publicView(detail: InvoiceDetail, cardAvailable: boolean) {
  const { invoice, organisation, department } = detail;
  return {
    number: invoice.number,
    status: invoice.status,
    organisationName: organisation.name,
    organisationSite: organisation.site,
    remitTo: organisation.remitTo,
    departmentName: department.name,
    currency: organisation.currency,
    subtotalCents: invoice.subtotalCents,
    taxCents: invoice.taxCents,
    taxRateBps: invoice.taxRateBps,
    totalCents: invoice.totalCents,
    issuedOn: invoice.issuedOn,
    dueOn: invoice.dueOn,
    periodStart: invoice.periodStart,
    periodEnd: invoice.periodEnd,
    permitCount: detail.lines.length,
    cardAvailable,
  };
}

async function invoiceFor(
  ctx: { reads: { getInvoiceByPayToken(t: string): Promise<InvoiceDetail | null> } },
  t: string,
) {
  const detail = await ctx.reads.getInvoiceByPayToken(t);
  if (!detail || detail.invoice.status === "draft") {
    throw new TRPCError({ code: "NOT_FOUND", message: "This payment link is not valid." });
  }
  return detail;
}

export const payRouter = router({
  /** The public summary behind a pay link. */
  invoice: paymentProcedure
    .input(z.object({ token }))
    .query(async ({ ctx, input }) => publicView(await invoiceFor(ctx, input.token), Boolean(ctx.payments))),

  /** Opens a Stripe Checkout Session for the invoice total and returns its URL. */
  startCheckout: paymentProcedure.input(z.object({ token })).mutation(async ({ ctx, input }) => {
    if (!ctx.payments) {
      throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Card payments are not set up." });
    }
    const detail = await invoiceFor(ctx, input.token);
    if (detail.invoice.status !== "sent") {
      throw new TRPCError({ code: "CONFLICT", message: "This invoice is not open for payment." });
    }
    const page = payUrl(ctx.origin, input.token);
    return ctx.payments.createCheckout({
      payToken: input.token,
      invoiceId: detail.invoice.id,
      invoiceNumber: detail.invoice.number!,
      organisationId: detail.organisation.id,
      organisationName: detail.organisation.name,
      departmentName: detail.department.name,
      email: detail.department.contactEmail,
      amountCents: detail.invoice.totalCents,
      currency: detail.organisation.currency,
      // Stripe fills in {CHECKOUT_SESSION_ID}; the page confirms with it.
      successUrl: `${page}?session_id={CHECKOUT_SESSION_ID}`,
      cancelUrl: `${page}?cancelled=1`,
    });
  }),

  /**
   * Called by the pay page on return from Checkout. Retrieves the session
   * from Stripe server side (the browser's word is never taken for it) and
   * marks the invoice paid if Stripe says it was. Safe to call repeatedly.
   */
  confirm: paymentProcedure
    .input(z.object({ token, sessionId: z.string().regex(/^cs_(test|live)_[A-Za-z0-9]+$/) }))
    .mutation(async ({ ctx, input }) => {
      if (!ctx.payments) {
        throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Card payments are not set up." });
      }
      const session = await ctx.payments.retrieveCheckout(input.sessionId);
      try {
        const { outcome } = await settleCheckout(ctx.writes, session, ctx.now(), input.token);
        return { outcome };
      } catch (error) {
        if (error instanceof SessionMismatchError) {
          throw new TRPCError({ code: "BAD_REQUEST", message: error.message });
        }
        throw error;
      }
    }),
});
