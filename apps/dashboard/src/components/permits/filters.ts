import { addCalendarDays, isCalendarDay, monthRange, type PermitBillingFilter } from "@offstreet/domain";

/** Date presets. Invoicing is usually monthly, so the default is last month. */
export type Period = "last-month" | "this-month" | "last-90-days" | "custom" | "all";

export const periodLabels: Record<Period, string> = {
  "last-month": "Last month",
  "this-month": "This month",
  "last-90-days": "Last 90 days",
  custom: "Custom dates",
  all: "All dates",
};

export const billingLabels: Record<PermitBillingFilter, string> = {
  billable: "To bill",
  invoiced: "Invoiced",
  voided: "Voided",
  all: "All",
};

/** Everything the permit list keeps in the URL. */
export interface PermitListParams {
  departmentId?: number;
  referenceCodeId?: number;
  period: Period;
  /** Only used when `period` is `custom`. */
  from?: string;
  to?: string;
  billing: PermitBillingFilter;
  search?: string;
  page: number;
}

const PERIODS = new Set<Period>(["last-month", "this-month", "last-90-days", "custom", "all"]);
const BILLING = new Set<PermitBillingFilter>(["billable", "invoiced", "voided", "all"]);

function positiveInt(value: string | null): number | undefined {
  if (!value || !/^\d+$/.test(value)) return undefined;
  const n = Number(value);
  return n > 0 ? n : undefined;
}

/** Reads params defensively: anything malformed falls back to its default. */
export function parseParams(params: URLSearchParams): PermitListParams {
  const period = params.get("period") as Period | null;
  const billing = params.get("show") as PermitBillingFilter | null;
  const from = params.get("from");
  const to = params.get("to");
  return {
    departmentId: positiveInt(params.get("department")),
    referenceCodeId: positiveInt(params.get("code")),
    period: period && PERIODS.has(period) ? period : "last-month",
    from: from && isCalendarDay(from) ? from : undefined,
    to: to && isCalendarDay(to) ? to : undefined,
    billing: billing && BILLING.has(billing) ? billing : "billable",
    search: params.get("q")?.trim() || undefined,
    page: positiveInt(params.get("page")) ?? 1,
  };
}

/** The inverse of `parseParams`; defaults are left out to keep URLs short. */
export function toSearchParams(p: PermitListParams): URLSearchParams {
  const out = new URLSearchParams();
  if (p.departmentId) out.set("department", String(p.departmentId));
  if (p.referenceCodeId) out.set("code", String(p.referenceCodeId));
  if (p.period !== "last-month") out.set("period", p.period);
  if (p.period === "custom") {
    if (p.from) out.set("from", p.from);
    if (p.to) out.set("to", p.to);
  }
  if (p.billing !== "billable") out.set("show", p.billing);
  if (p.search) out.set("q", p.search);
  if (p.page > 1) out.set("page", String(p.page));
  return out;
}

/** Turns a period into concrete days, relative to `today` in the organisation's zone. */
export function resolvePeriod(p: PermitListParams, today: string): { from?: string; to?: string } {
  switch (p.period) {
    case "last-month":
      return monthRange(today, -1);
    case "this-month":
      return { from: monthRange(today).from, to: today };
    case "last-90-days":
      return { from: addCalendarDays(today, -89), to: today };
    case "custom": {
      if (p.from && p.to && p.from > p.to) return { from: p.to, to: p.from };
      return { from: p.from, to: p.to };
    }
    case "all":
      return {};
  }
}
