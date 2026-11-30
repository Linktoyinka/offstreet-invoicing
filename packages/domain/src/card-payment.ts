import { InvoicingError } from "./invoicing";
import type { DepartmentKind, Invoice } from "./types";

/**
 * Card payment of invoices by external event organisers.
 *
 * When an invoice to an external organiser is sent it gets a pay token:
 * 32 random bytes, base64url. The public pay page is addressed by that
 * token, never by the invoice id, so links cannot be guessed or walked.
 * Internal departments settle by journal entry and get no token.
 */

/** Whether invoices to this kind of department can be paid by card. */
export function acceptsCardPayment(kind: DepartmentKind): boolean {
  return kind === "external";
}

export function newPayToken(): string {
  const bytes = new Uint8Array(32);
  globalThis.crypto.getRandomValues(bytes);
  let binary = "";
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

const TOKEN_RE = /^[A-Za-z0-9_-]{43}$/;

export function isPayToken(value: string): boolean {
  return TOKEN_RE.test(value);
}

/** The public link an organiser pays from. `base` is the app's origin. */
export function payUrl(base: string, token: string): string {
  return `${base.replace(/\/+$/, "")}/pay/${token}`;
}

export interface CardPayment {
  /** Processor reference recorded on the invoice, e.g. the Stripe PaymentIntent id. */
  reference: string;
  amountCents: number;
  currency: string;
  paidAt: Date;
}

/**
 * Checks that a reported card payment settles this invoice exactly.
 * Returns "already_paid" when it was recorded before (a retried return
 * from checkout, or the webhook and the return page both arriving), so the
 * caller can treat repeats as success without writing twice.
 */
export function checkCardPayment(
  invoice: Pick<Invoice, "status" | "totalCents" | "paymentReference" | "payToken">,
  currency: string,
  payment: CardPayment,
): "record" | "already_paid" {
  if (invoice.status === "paid") {
    if (invoice.paymentReference === payment.reference) return "already_paid";
    throw new InvoicingError("invalid_status", "This invoice was already paid by another payment.");
  }
  if (invoice.status !== "sent" || !invoice.payToken) {
    throw new InvoicingError("invalid_status", "This invoice cannot be paid by card.");
  }
  if (
    payment.amountCents !== invoice.totalCents ||
    payment.currency.toLowerCase() !== currency.toLowerCase()
  ) {
    throw new InvoicingError("invalid_input", "The payment amount does not match the invoice total.");
  }
  if (!payment.reference.trim()) throw new InvoicingError("invalid_input", "The payment has no reference.");
  return "record";
}
