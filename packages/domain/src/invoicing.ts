import { calculateTotals, GST_RATE_BPS } from "./money";
import { calendarDayIn } from "./time";
import type { Department, InvoiceGrouping, LedgerCode, Organisation, Permit, PermitType } from "./types";

/** A rule an invoicing command refused to break. The API turns these into 4xx errors. */
export class InvoicingError extends Error {
  constructor(
    readonly code:
      | "permits_unavailable"
      | "nothing_selected"
      | "too_many_permits"
      | "invoice_not_found"
      | "not_a_draft"
      | "line_not_found"
      | "invalid_status"
      | "invalid_input",
    message: string,
    /** Permit ids that caused `permits_unavailable`. */
    readonly permitIds: number[] = [],
  ) {
    super(message);
    this.name = "InvoicingError";
  }
}

/** Most permits one drafting command accepts. */
export const MAX_PERMITS_PER_DRAFT = 2_000;

/** A permit with what drafting needs to know about it. */
export interface DraftablePermit {
  permit: Permit;
  referenceCode: string;
  ledger: LedgerCode;
  department: Department;
  eventName: string | null;
}

export interface PlannedLine {
  permitId: number;
  description: string;
  ledgerCode: string;
  serviceDate: string;
  amountCents: number;
}

/** One invoice the drafting command will create. */
export interface PlannedInvoice {
  departmentId: number;
  departmentName: string;
  departmentKind: Department["kind"];
  /** Set only when grouping by ledger code. */
  ledgerCodeId: number | null;
  /** The single ledger code on the invoice, or null when lines span several. */
  ledgerCode: string | null;
  groupedBy: InvoiceGrouping;
  periodStart: string;
  periodEnd: string;
  taxRateBps: number;
  subtotalCents: number;
  taxCents: number;
  totalCents: number;
  lines: PlannedLine[];
}

const typeNames: Record<PermitType, string> = {
  daily_visitor: "Daily visitor permit",
  event: "Event permit",
  multi_day: "Multi-day permit",
  contractor: "Contractor permit",
};

/** "Fall Open House, 640 CBK (SK), Visitor Lot B, conf. QV7K3M9P" */
export function lineDescription(p: DraftablePermit): string {
  const what = p.eventName ?? typeNames[p.permit.permitType];
  return `${what}, ${p.permit.plate} (${p.permit.region}), ${p.permit.location}, conf. ${p.permit.confirmationNumber}`.slice(
    0,
    200,
  );
}

/** Why a permit cannot be billed right now, or null if it can. */
export function unavailableReason(
  permit: Pick<Permit, "organisationId" | "status" | "invoiceId"> | undefined,
  organisationId: string,
): string | null {
  if (!permit) return "not found";
  if (permit.organisationId !== organisationId) return "belongs to another organisation";
  if (permit.status === "voided") return "voided";
  if (permit.invoiceId !== null) return "already on an invoice";
  return null;
}

/**
 * Splits billable permits into draft invoices: one per department, or one
 * per ledger code. Lines are ordered by service date; invoices by
 * department name then ledger code. External organisers are charged GST;
 * internal departments are billed back without tax.
 */
export function planDrafts(
  org: Organisation,
  permits: readonly DraftablePermit[],
  groupBy: InvoiceGrouping,
): PlannedInvoice[] {
  const groups = new Map<string, DraftablePermit[]>();
  for (const p of permits) {
    const key = groupBy === "department" ? `d${p.department.id}` : `l${p.ledger.id}`;
    const group = groups.get(key);
    if (group) group.push(p);
    else groups.set(key, [p]);
  }

  const planned = [...groups.values()].map((group): PlannedInvoice => {
    const sorted = [...group].sort(
      (a, b) => a.permit.startsAt.getTime() - b.permit.startsAt.getTime() || a.permit.id - b.permit.id,
    );
    const lines = sorted.map((p): PlannedLine => ({
      permitId: p.permit.id,
      description: lineDescription(p),
      ledgerCode: p.ledger.code,
      serviceDate: calendarDayIn(p.permit.startsAt, org.timezone),
      amountCents: p.permit.amountCents,
    }));
    const first = sorted[0]!;
    const taxRateBps = first.department.kind === "external" ? GST_RATE_BPS : 0;
    const ledgerCodes = new Set(lines.map((l) => l.ledgerCode));
    return {
      departmentId: first.department.id,
      departmentName: first.department.name,
      departmentKind: first.department.kind,
      ledgerCodeId: groupBy === "ledger_code" ? first.ledger.id : null,
      ledgerCode: ledgerCodes.size === 1 ? first.ledger.code : null,
      groupedBy: groupBy,
      periodStart: lines[0]!.serviceDate,
      periodEnd: lines.reduce((max, l) => (l.serviceDate > max ? l.serviceDate : max), lines[0]!.serviceDate),
      taxRateBps,
      ...calculateTotals(
        lines.map((l) => l.amountCents),
        taxRateBps,
      ),
      lines,
    };
  });

  return planned.sort(
    (a, b) =>
      a.departmentName.localeCompare(b.departmentName) ||
      (a.ledgerCode ?? "").localeCompare(b.ledgerCode ?? ""),
  );
}

/** Rejects empty or oversized selections before any storage work. */
export function assertDraftableSelection(permitIds: readonly number[]): number[] {
  const unique = [...new Set(permitIds)];
  if (unique.length === 0) throw new InvoicingError("nothing_selected", "Select at least one permit.");
  if (unique.length > MAX_PERMITS_PER_DRAFT) {
    throw new InvoicingError(
      "too_many_permits",
      `Draft at most ${MAX_PERMITS_PER_DRAFT.toLocaleString("en-CA")} permits at a time.`,
    );
  }
  return unique;
}
