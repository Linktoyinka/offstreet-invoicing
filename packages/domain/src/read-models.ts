import type { PlannedInvoice } from "./invoicing";
import type {
  DepartmentKind,
  Invoice,
  InvoiceGrouping,
  InvoiceStatus,
  Organisation,
  PermitStatus,
  PermitType,
} from "./types";

/**
 * Shapes returned by queries. They are flattened for the screens that use
 * them, so the UI never stitches records together itself.
 */

/** Which permits a list shows. `billable` = not voided and not on an open invoice. */
export type PermitBillingFilter = "billable" | "invoiced" | "voided" | "all";

export interface PermitFilter {
  organisationId: string;
  departmentId?: number;
  referenceCodeId?: number;
  /** First local day to include, `YYYY-MM-DD`, by permit start. */
  from?: string;
  /** Last local day to include, `YYYY-MM-DD`, by permit start. */
  to?: string;
  billing: PermitBillingFilter;
  /** Matches the start of a plate (spaces ignored) or a confirmation number. */
  search?: string;
}

export interface PermitRow {
  id: number;
  confirmationNumber: string;
  plate: string;
  region: string;
  permitType: PermitType;
  location: string;
  startsAt: Date;
  endsAt: Date;
  amountCents: number;
  status: PermitStatus;
  invoiceId: number | null;
  invoiceNumber: string | null;
  referenceCode: string;
  ledgerCode: string;
  departmentId: number;
  departmentName: string;
  eventName: string | null;
}

export interface PermitPage {
  rows: PermitRow[];
  /** Matching permits across all pages. */
  total: number;
  /** Sum of `amountCents` across all matching permits. */
  totalAmountCents: number;
  page: number;
  pageSize: number;
}

/** A permit id with its amount, enough to total a selection. */
export interface PermitAmount {
  id: number;
  amountCents: number;
}

export interface PermitFilterOptions {
  departments: { id: number; name: string; kind: DepartmentKind }[];
  referenceCodes: { id: number; code: string; description: string; departmentId: number }[];
  /** Local days of the earliest and latest permit, or null with no permits. */
  firstDay: string | null;
  lastDay: string | null;
}

/** Normalises user input for plate and confirmation search. */
export function normaliseSearch(search: string | undefined): string | undefined {
  const value = search?.replace(/[\s-]+/g, "").toUpperCase();
  return value ? value : undefined;
}

/** What drafting would create, shown before the user confirms. Lines are left out. */
export interface DraftPreview {
  groupBy: InvoiceGrouping;
  invoices: (Omit<PlannedInvoice, "lines"> & { lineCount: number })[];
  /** Selected permits that cannot be billed, and why. */
  unavailable: { permitId: number; reason: string }[];
}

export interface InvoiceFilter {
  organisationId: string;
  status?: InvoiceStatus;
}

export interface InvoiceSummary {
  id: number;
  /** Null while the invoice is a draft. */
  number: string | null;
  status: InvoiceStatus;
  departmentId: number;
  departmentName: string;
  departmentKind: DepartmentKind;
  ledgerCode: string | null;
  groupedBy: InvoiceGrouping;
  lineCount: number;
  periodStart: string;
  periodEnd: string;
  totalCents: number;
  issuedOn: string | null;
  dueOn: string | null;
  createdAt: Date;
}

export interface InvoicePage {
  rows: InvoiceSummary[];
  total: number;
  /** Count per status for the organisation, ignoring the status filter. */
  counts: Record<InvoiceStatus, number>;
  page: number;
  pageSize: number;
}

export interface InvoiceLineRow {
  id: number;
  permitId: number;
  confirmationNumber: string;
  plate: string;
  region: string;
  description: string;
  ledgerCode: string;
  serviceDate: string;
  amountCents: number;
}

export type InvoiceActivityKind = "drafted" | "line_removed" | "sent" | "paid" | "voided";

export interface InvoiceActivityRow {
  kind: InvoiceActivityKind;
  occurredAt: Date;
  actor: string;
  detail: string | null;
}

export interface InvoiceDetail {
  invoice: Invoice;
  organisation: Organisation;
  department: { id: number; name: string; kind: DepartmentKind; contactName: string; contactEmail: string };
  ledgerCode: string | null;
  lines: InvoiceLineRow[];
  activity: InvoiceActivityRow[];
  /** Emails recorded for this invoice, oldest first. */
  emails: OutboxEmail[];
}

/**
 * An email the app would deliver. The concept has no mail provider, so
 * messages are stored in an outbox table and shown in the UI instead.
 */
export interface OutboxEmail {
  to: string;
  subject: string;
  body: string;
  createdAt: Date;
}

/** "QVU-2026-0007", or "Draft 12" before a number is allocated. */
export function invoiceLabel(invoice: { id: number; number: string | null }): string {
  return invoice.number ?? `Draft ${invoice.id}`;
}
