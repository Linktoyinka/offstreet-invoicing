/**
 * Storage ports. Query procedures receive only `InvoicingReads`; command
 * procedures receive `InvoicingWrites`. The MySQL layer and the in-memory
 * store both implement these, so the API never knows which one it has.
 */

import type {
  DraftPreview,
  InvoiceDetail,
  InvoiceFilter,
  InvoicePage,
  PermitAmount,
  PermitFilter,
  PermitFilterOptions,
  PermitPage,
} from "./read-models";
import type { OpenInvoice } from "./aging";
import type { CardPayment } from "./card-payment";
import type { PostedInvoice } from "./ledger-export";
import type { InvoiceGrouping, Organisation } from "./types";

/** Which implementation is behind the ports; reported by the health query. */
export type StoreKind = "mysql" | "memory";

/** Everything a query may do: read, never change. */
export interface InvoicingReads {
  readonly kind: StoreKind;
  /** Resolves when storage answers; rejects if it cannot be reached. */
  ping(): Promise<void>;

  /** Every organisation, by name then site. */
  listOrganisations(): Promise<Organisation[]>;
  /** Departments, reference codes and the date span used to build permit filters. */
  permitFilterOptions(organisationId: string): Promise<PermitFilterOptions>;
  /** One page of permits, newest first, with totals across every page. */
  listPermits(filter: PermitFilter, page: number, pageSize: number): Promise<PermitPage>;
  /** Ids and amounts of every matching permit (up to `limit`), for "select all". */
  matchingPermits(filter: PermitFilter, limit: number): Promise<PermitAmount[]>;

  /** What `draftInvoices` would create for these permits, without creating anything. */
  previewDrafts(
    organisationId: string,
    permitIds: readonly number[],
    groupBy: InvoiceGrouping,
  ): Promise<DraftPreview>;
  /** Invoices newest first, with a count per status. */
  listInvoices(filter: InvoiceFilter, page: number, pageSize: number): Promise<InvoicePage>;
  /** One invoice with its lines and activity, or null if it is not in this organisation. */
  getInvoice(organisationId: string, invoiceId: number): Promise<InvoiceDetail | null>;
  /** Sent, unpaid invoices: the input to the aging report. */
  listOpenInvoices(organisationId: string): Promise<OpenInvoice[]>;
  /** Invoices sent or paid with an issue date in [from, to], with net cents per ledger code. */
  listPostedInvoices(organisationId: string, from: string, to: string): Promise<PostedInvoice[]>;
  /** The invoice behind a public pay link, or null. */
  getInvoiceByPayToken(payToken: string): Promise<InvoiceDetail | null>;
}

/** Who did it and when, recorded on every command. */
export interface CommandMeta {
  organisationId: string;
  actor: string;
  now: Date;
}

export interface DraftInvoicesCommand extends CommandMeta {
  permitIds: readonly number[];
  groupBy: InvoiceGrouping;
}

export interface DraftLineCommand extends CommandMeta {
  invoiceId: number;
  lineId: number;
}

export interface InvoiceCommand extends CommandMeta {
  invoiceId: number;
}

export interface SendInvoiceCommand extends InvoiceCommand {
  /** Defaults to the department's billing contact. */
  to?: string;
  /** App origin, used to put the card-payment link in the email to external organisers. */
  payLinkBase?: string;
}

export interface RecordCardPaymentCommand {
  /** The invoice's pay token: card payments are matched by token, never by id from the browser. */
  payToken: string;
  payment: CardPayment;
  actor: string;
  now: Date;
}

export interface MarkPaidCommand extends InvoiceCommand {
  /** Local day the money arrived, `YYYY-MM-DD`. */
  paidOn: string;
  /** Journal entry, cheque or card payment reference. */
  reference: string;
}

export interface VoidInvoiceCommand extends InvoiceCommand {
  reason: string;
}

/**
 * Everything a command may do. Each method is one state change that either
 * fully happens or does not (one transaction in MySQL). Methods are added
 * as the invoicing commands land.
 */
export interface InvoicingWrites {
  /**
   * Creates draft invoices from billable permits and marks those permits as
   * invoiced, all or nothing. Throws `InvoicingError("permits_unavailable")`
   * if any permit was voided, billed or not found, including by a
   * concurrent draft.
   */
  draftInvoices(command: DraftInvoicesCommand): Promise<{ invoiceIds: number[] }>;
  /** Takes one permit off a draft and frees it for billing; discards the draft if it was the last line. */
  removeDraftLine(command: DraftLineCommand): Promise<{ remainingLines: number }>;
  /** Deletes a draft and frees its permits. Sent invoices are voided instead, never deleted. */
  discardDraft(command: InvoiceCommand): Promise<void>;
  /**
   * Issues a draft: allocates the next number for the organisation and year
   * (under a row lock in MySQL), sets issue and due dates, and records the
   * email in the outbox.
   */
  sendInvoice(command: SendInvoiceCommand): Promise<{ number: string }>;
  /** Records payment of a sent invoice. */
  markInvoicePaid(command: MarkPaidCommand): Promise<void>;
  /** Cancels a sent invoice. Its number is kept; its permits can be billed again. */
  voidInvoice(command: VoidInvoiceCommand): Promise<void>;
  /**
   * Marks an invoice paid from a confirmed card payment. Idempotent: the
   * same payment reported twice returns `already_paid` and changes nothing.
   */
  recordCardPayment(
    command: RecordCardPaymentCommand,
  ): Promise<{ invoiceId: number; outcome: "paid" | "already_paid" }>;
}
