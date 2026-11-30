import { InvoicingError } from "./invoicing";
import { formatCents } from "./money";
import type { InvoiceDetail } from "./read-models";
import { addCalendarDays, calendarDayIn, isCalendarDay } from "./time";
import type { Invoice, InvoiceStatus } from "./types";

/**
 * The invoice lifecycle:
 *
 *   draft --send--> sent --mark paid--> paid
 *                    |
 *                    +--void--> void   (permits return to the billable list)
 *
 * Drafts are discarded rather than voided: they were never issued.
 */
const allowed: Record<"send" | "pay" | "void", InvoiceStatus> = {
  send: "draft",
  pay: "sent",
  void: "sent",
};

export function assertTransition(invoice: Pick<Invoice, "status">, action: keyof typeof allowed): void {
  if (invoice.status !== allowed[action]) {
    const verbs = { send: "sent", pay: "marked paid", void: "voided" };
    throw new InvoicingError(
      "invalid_status",
      `A ${invoice.status} invoice cannot be ${verbs[action]}. Only ${allowed[action]} invoices can.`,
    );
  }
}

/** `QVU-2026-0007`: prefix, issue year, then a counter per organisation and year. */
export function formatInvoiceNumber(prefix: string, year: number, sequence: number): string {
  return `${prefix}-${year}-${String(sequence).padStart(4, "0")}`;
}

/** Issue and due dates for an invoice sent at `now`, in the organisation's own calendar. */
export function issueDates(now: Date, timezone: string, paymentTermsDays: number) {
  const issuedOn = calendarDayIn(now, timezone);
  return {
    issuedOn,
    dueOn: addCalendarDays(issuedOn, paymentTermsDays),
    year: Number(issuedOn.slice(0, 4)),
  };
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function assertEmail(address: string): string {
  const trimmed = address.trim();
  if (!EMAIL_RE.test(trimmed) || trimmed.length > 190) {
    throw new InvoicingError("invalid_input", "Enter a valid email address.");
  }
  return trimmed;
}

export function assertPaidOn(paidOn: string, issuedOn: string | null, today: string): string {
  if (!isCalendarDay(paidOn))
    throw new InvoicingError("invalid_input", "Enter the payment date as YYYY-MM-DD.");
  if (paidOn > today) throw new InvoicingError("invalid_input", "The payment date cannot be in the future.");
  if (issuedOn && paidOn < issuedOn) {
    throw new InvoicingError("invalid_input", "The payment date cannot be before the invoice was issued.");
  }
  return paidOn;
}

/** The email that goes with a sent invoice. Plain text: finance mailboxes strip HTML anyway. */
export function invoiceEmail(detail: InvoiceDetail, number: string, dueOn: string, cardPayUrl?: string) {
  const { organisation: org, department, invoice, lines } = detail;
  const total = formatCents(invoice.totalCents, org.currency);
  const subject = `Invoice ${number} from ${org.name}: ${total} due ${dueOn}`;
  const body = [
    `Hello ${department.contactName},`,
    "",
    `Please find invoice ${number} for parking permits issued to ${department.name} between ${invoice.periodStart} and ${invoice.periodEnd}.`,
    "",
    `Permits: ${lines.length}`,
    `Total: ${total}${invoice.taxCents > 0 ? ` (includes GST ${formatCents(invoice.taxCents, org.currency)})` : ""}`,
    `Due: ${dueOn} (net ${org.paymentTermsDays} days)`,
    ...(detail.ledgerCode ? [`Ledger code: ${detail.ledgerCode}`] : []),
    "",
    department.kind === "internal"
      ? "Internal departments: this will be settled by journal entry against the ledger code above unless you reply by the due date."
      : [...(cardPayUrl ? [`Pay by card: ${cardPayUrl}`, ""] : []), `Or remit to:\n${org.remitTo}`].join(
          "\n",
        ),
    "",
    "The invoice is attached as a PDF.",
    "",
    org.name,
    org.site,
  ].join("\n");
  return { subject, body };
}
