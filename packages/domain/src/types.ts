/**
 * Core records shared by the API, the MySQL layer and the in-memory store.
 * Money is always integer cents; dates are UTC `Date` objects and are only
 * converted to the organisation's time zone for display.
 */

export type DepartmentKind = "internal" | "external";
export type PermitType = "daily_visitor" | "event" | "multi_day" | "contractor";
export type PermitStatus = "active" | "expired" | "voided";
export type InvoiceStatus = "draft" | "sent" | "paid" | "void";
export type InvoiceGrouping = "department" | "ledger_code";

export interface Organisation {
  id: string;
  name: string;
  site: string;
  invoicePrefix: string;
  timezone: string;
  currency: "CAD" | "USD";
  paymentTermsDays: number;
  gstNumber: string | null;
  remitTo: string;
}

export interface Department {
  id: number;
  organisationId: string;
  name: string;
  kind: DepartmentKind;
  contactName: string;
  contactEmail: string;
}

export interface LedgerCode {
  id: number;
  organisationId: string;
  departmentId: number;
  code: string;
  description: string;
}

export interface ReferenceCode {
  id: number;
  organisationId: string;
  ledgerCodeId: number;
  code: string;
  description: string;
}

export interface ParkingEvent {
  id: number;
  organisationId: string;
  departmentId: number;
  name: string;
  location: string;
  startsAt: Date;
  endsAt: Date;
}

export interface Permit {
  id: number;
  organisationId: string;
  confirmationNumber: string;
  plate: string;
  region: string;
  permitType: PermitType;
  location: string;
  referenceCodeId: number;
  eventId: number | null;
  startsAt: Date;
  endsAt: Date;
  amountCents: number;
  status: PermitStatus;
  invoiceId: number | null;
}

export interface Invoice {
  id: number;
  organisationId: string;
  number: string;
  departmentId: number;
  ledgerCodeId: number | null;
  groupedBy: InvoiceGrouping;
  status: InvoiceStatus;
  periodStart: string;
  periodEnd: string;
  subtotalCents: number;
  taxRateBps: number;
  taxCents: number;
  totalCents: number;
  issuedOn: string | null;
  dueOn: string | null;
  sentAt: Date | null;
  sentTo: string | null;
  paidAt: Date | null;
  paymentReference: string | null;
  voidedAt: Date | null;
  voidReason: string | null;
  createdAt: Date;
}

export interface InvoiceLine {
  id: number;
  invoiceId: number;
  permitId: number;
  description: string;
  ledgerCode: string;
  serviceDate: string;
  amountCents: number;
}
