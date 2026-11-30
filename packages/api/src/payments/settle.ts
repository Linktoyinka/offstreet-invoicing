import type { InvoicingWrites } from "@offstreet/domain";
import type { CheckoutSessionInfo } from "./gateway";

export type SettleOutcome = "paid" | "already_paid" | "pending";

/**
 * Applies a Checkout Session to its invoice. Used by both the return page
 * (no webhook needed) and the optional webhook, and safe to run any number
 * of times for the same session.
 *
 * `expectedToken` is the token from the page URL; the session's metadata
 * must match it, so one invoice's page cannot settle another invoice.
 */
export async function settleCheckout(
  writes: InvoicingWrites,
  session: CheckoutSessionInfo,
  now: Date,
  expectedToken?: string,
): Promise<{ outcome: SettleOutcome; invoiceId?: number }> {
  const token = session.metadata.pay_token;
  if (!token || (expectedToken !== undefined && token !== expectedToken)) {
    throw new SessionMismatchError();
  }
  if (session.paymentStatus !== "paid") return { outcome: "pending" };
  if (session.amountTotal === null || !session.currency) throw new SessionMismatchError();

  const result = await writes.recordCardPayment({
    payToken: token,
    payment: {
      reference: session.paymentIntentId ?? session.id,
      amountCents: session.amountTotal,
      currency: session.currency,
      paidAt: now,
    },
    actor: "Stripe Checkout",
    now,
  });
  return result;
}

export class SessionMismatchError extends Error {
  constructor() {
    super("This checkout session does not belong to this invoice.");
    this.name = "SessionMismatchError";
  }
}
