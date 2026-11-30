import type { DepartmentKind, PermitStatus, PermitType } from "./types";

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
