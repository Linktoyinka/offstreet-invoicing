/**
 * Core records shared by the API, the MySQL layer and the in-memory store.
 * Money is always integer cents; instants are UTC `Date` objects; calendar
 * dates that print on an invoice are `YYYY-MM-DD` strings in the
 * organisation's own time zone.
 */

/** `internal` departments are billed back without tax; `external` organisers are charged GST. */
export type DepartmentKind = "internal" | "external";
export type PermitType = "daily_visitor" | "event" | "multi_day" | "contractor";
/** Voided permits are never billed. */
export type PermitStatus = "active" | "expired" | "voided";
/** `draft` -> `sent` -> `paid`; `draft` or `sent` -> `void`. */
export type InvoiceStatus = "draft" | "sent" | "paid" | "void";
/** How selected permits are split into invoices: one per department, or one per ledger code. */
export type InvoiceGrouping = "department" | "ledger_code";

/** A campus or operator site using Offstreet. Everything else belongs to one. */
export interface Organisation {
  /** Short stable key, e.g. `qvu-main`. */
  id: string;
  name: string;
  /** Campus or site name shown under the organisation, e.g. "Main campus". */
  site: string;
  /** Invoice number prefix, e.g. `QVU` gives `QVU-2026-0001`. */
  invoicePrefix: string;
  /** IANA zone used for invoice dates, e.g. `America/Regina`. */
  timezone: string;
  currency: "CAD" | "USD";
  /** Days from issue to due date. */
  paymentTermsDays: number;
  /** GST/HST registration number printed on invoices to external organisers. */
  gstNumber: string | null;
  /** Remittance block printed on invoices, newline separated. */
  remitTo: string;
}

/** Who gets billed: a campus department or an outside event organiser. */
export interface Department {
  id: number;
  organisationId: string;
  name: string;
  kind: DepartmentKind;
  /** Person the invoice is addressed to. */
  contactName: string;
  /** Where a sent invoice goes. */
  contactEmail: string;
}

/** General-ledger account a department's parking charges are booked to. */
export interface LedgerCode {
  id: number;
  organisationId: string;
  /** The department that owns, and pays from, this account. */
  departmentId: number;
  /** Finance's account string, e.g. `4105-220-31`. */
  code: string;
  description: string;
}

/**
 * Offstreet's reference code (formerly billing code): what a permit is
 * issued under. Each maps to one ledger code, which is how a permit finds
 * the department that pays for it.
 */
export interface ReferenceCode {
  id: number;
  organisationId: string;
  ledgerCodeId: number;
  code: string;
  description: string;
}

/** An event that guests registered parking for. */
export interface ParkingEvent {
  id: number;
  organisationId: string;
  /** Hosting department. */
  departmentId: number;
  name: string;
  location: string;
  startsAt: Date;
  endsAt: Date;
}

/** One virtual permit for one plate, as issued by Offstreet. */
export interface Permit {
  id: number;
  organisationId: string;
  /** Number the parker sees in their confirmation, e.g. `QV7K3M9P`. */
  confirmationNumber: string;
  plate: string;
  /** Province or state of the plate, e.g. `SK`. */
  region: string;
  permitType: PermitType;
  /** Lot or parkade name. */
  location: string;
  referenceCodeId: number;
  eventId: number | null;
  startsAt: Date;
  endsAt: Date;
  /** What the department owes for this permit. */
  amountCents: number;
  status: PermitStatus;
  /** The open invoice this permit is billed on; `null` when not yet billed or its invoice was voided. */
  invoiceId: number | null;
}

/** A bill for one department (or one ledger code), built from permits. */
export interface Invoice {
  id: number;
  organisationId: string;
  /**
   * Human number, unique per organisation and year, e.g. `QVU-2026-0007`.
   * Drafts have none: the number is allocated when the invoice is sent, so
   * discarded drafts never leave gaps in the sequence.
   */
  number: string | null;
  /** Who is billed. */
  departmentId: number;
  /** Set when the invoice was grouped by ledger code. */
  ledgerCodeId: number | null;
  groupedBy: InvoiceGrouping;
  status: InvoiceStatus;
  /** First and last service dates covered, `YYYY-MM-DD`. */
  periodStart: string;
  periodEnd: string;
  subtotalCents: number;
  /** Tax rate in basis points; `500` is 5% GST, `0` for internal bill-backs. */
  taxRateBps: number;
  taxCents: number;
  totalCents: number;
  /** Set when the invoice is sent. */
  issuedOn: string | null;
  /** `issuedOn` plus the organisation's payment terms. */
  dueOn: string | null;
  sentAt: Date | null;
  sentTo: string | null;
  paidAt: Date | null;
  /** Journal entry, cheque or card payment reference recorded when paid. */
  paymentReference: string | null;
  voidedAt: Date | null;
  voidReason: string | null;
  /**
   * Secret for the public card-payment page. Set when an invoice to an
   * external organiser is sent; null for drafts and internal departments.
   */
  payToken: string | null;
  createdAt: Date;
}

/** One permit on an invoice. Ledger code and amount are copied so later edits to codes do not rewrite history. */
export interface InvoiceLine {
  id: number;
  invoiceId: number;
  permitId: number;
  description: string;
  ledgerCode: string;
  /** Day the permit started, `YYYY-MM-DD` in the organisation's time zone. */
  serviceDate: string;
  amountCents: number;
}
