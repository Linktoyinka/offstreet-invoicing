import { daysBetween } from "./time";
import type { DepartmentKind } from "./types";

/** Receivables aging buckets, by days past the due date. */
export const AGING_BUCKETS = [
  { key: "current", label: "Current", minDays: -Infinity, maxDays: 0 },
  { key: "d1_30", label: "1 to 30 days", minDays: 1, maxDays: 30 },
  { key: "d31_60", label: "31 to 60 days", minDays: 31, maxDays: 60 },
  { key: "d61_90", label: "61 to 90 days", minDays: 61, maxDays: 90 },
  { key: "d90_plus", label: "Over 90 days", minDays: 91, maxDays: Infinity },
] as const;

export type AgingBucket = (typeof AGING_BUCKETS)[number]["key"];
export type BucketAmounts = Record<AgingBucket, number>;

/** A sent, unpaid invoice: everything the aging report needs. */
export interface OpenInvoice {
  id: number;
  number: string;
  departmentId: number;
  departmentName: string;
  departmentKind: DepartmentKind;
  issuedOn: string;
  dueOn: string;
  totalCents: number;
}

export interface AgedInvoice extends OpenInvoice {
  /** Negative while not yet due. */
  daysOverdue: number;
  bucket: AgingBucket;
}

export interface AgingReport {
  asOf: string;
  totals: BucketAmounts & { open: number; overdue: number };
  departments: (BucketAmounts & {
    departmentId: number;
    departmentName: string;
    departmentKind: DepartmentKind;
    open: number;
    invoices: number;
  })[];
  /** Overdue invoices, most overdue first. */
  overdue: AgedInvoice[];
  openCount: number;
}

const emptyBuckets = (): BucketAmounts => ({ current: 0, d1_30: 0, d31_60: 0, d61_90: 0, d90_plus: 0 });

export function bucketFor(daysOverdue: number): AgingBucket {
  return AGING_BUCKETS.find((b) => daysOverdue >= b.minDays && daysOverdue <= b.maxDays)!.key;
}

/**
 * Ages open invoices as of a calendar day. An invoice due today is current;
 * it is one day overdue tomorrow. Invoices issued after `asOf` are ignored,
 * so the report can be re-run for a past date.
 */
export function buildAgingReport(open: readonly OpenInvoice[], asOf: string): AgingReport {
  const aged = open
    .filter((i) => i.issuedOn <= asOf)
    .map((i): AgedInvoice => {
      const daysOverdue = daysBetween(i.dueOn, asOf);
      return { ...i, daysOverdue, bucket: bucketFor(daysOverdue) };
    });

  const totals = { ...emptyBuckets(), open: 0, overdue: 0 };
  const byDepartment = new Map<number, AgingReport["departments"][number]>();
  for (const invoice of aged) {
    totals[invoice.bucket] += invoice.totalCents;
    totals.open += invoice.totalCents;
    if (invoice.daysOverdue > 0) totals.overdue += invoice.totalCents;

    let row = byDepartment.get(invoice.departmentId);
    if (!row) {
      row = {
        ...emptyBuckets(),
        departmentId: invoice.departmentId,
        departmentName: invoice.departmentName,
        departmentKind: invoice.departmentKind,
        open: 0,
        invoices: 0,
      };
      byDepartment.set(invoice.departmentId, row);
    }
    row[invoice.bucket] += invoice.totalCents;
    row.open += invoice.totalCents;
    row.invoices++;
  }

  return {
    asOf,
    totals,
    // Biggest exposure first: overdue amount, then total open.
    departments: [...byDepartment.values()].sort(
      (a, b) => b.open - b.current - (a.open - a.current) || b.open - a.open,
    ),
    overdue: aged
      .filter((i) => i.daysOverdue > 0)
      .sort((a, b) => b.daysOverdue - a.daysOverdue || b.totalCents - a.totalCents),
    openCount: aged.length,
  };
}
