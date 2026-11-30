import type { InvoicingReads, InvoicingWrites } from "./ports";
import { startOfDayIn } from "./time";

/**
 * A short invoicing history for the sample data, so the invoice list and
 * the aging report have something real to show: September bill-backs sent
 * in mid September and early October (some paid, some not), and a November
 * invoice to an external organiser. It runs through the ordinary
 * commands with past clocks, so numbering, dates, emails and the activity
 * log are exactly what the app itself would have produced.
 */
interface HistoryStep {
  organisationId: string;
  department: string;
  /** Local service days to bill, inclusive. */
  from: string;
  to: string;
  /** Local day and hour the invoice was drafted and sent. */
  sentOn: string;
  paid?: { on: string; reference: string };
}

const STAFF = "Dana Whitford";
const ZONE = "America/Regina";

export const SAMPLE_HISTORY: HistoryStep[] = [
  // Mid-September run, net 30: due 16 October.
  {
    organisationId: "qvu-main",
    department: "Athletics",
    from: "2026-09-01",
    to: "2026-09-15",
    sentOn: "2026-09-16",
    paid: { on: "2026-10-09", reference: "JE-2026-03871" },
  },
  {
    organisationId: "qvu-main",
    department: "Conference and Event Services",
    from: "2026-09-01",
    to: "2026-09-15",
    sentOn: "2026-09-16",
  },
  // Month-end run for the rest of September: due 1 November.
  {
    organisationId: "qvu-main",
    department: "Admissions and Recruitment",
    from: "2026-09-01",
    to: "2026-09-30",
    sentOn: "2026-10-02",
    paid: { on: "2026-10-27", reference: "JE-2026-04102" },
  },
  {
    organisationId: "qvu-main",
    department: "Facilities Management",
    from: "2026-09-01",
    to: "2026-09-30",
    sentOn: "2026-10-02",
  },
  {
    organisationId: "qvu-main",
    department: "Faculty of Engineering and Applied Science",
    from: "2026-09-01",
    to: "2026-09-30",
    sentOn: "2026-10-02",
    paid: { on: "2026-11-05", reference: "JE-2026-04390" },
  },
  {
    organisationId: "qvu-main",
    department: "Alumni and Advancement",
    from: "2026-09-01",
    to: "2026-09-30",
    sentOn: "2026-10-02",
  },
  // An external organiser, billed after its event, with GST. The volleyball
  // tournament (21 to 22 November) is left unbilled for the demo.
  {
    organisationId: "qvu-main",
    department: "Prairie Robotics League",
    from: "2026-11-14",
    to: "2026-11-14",
    sentOn: "2026-11-16",
    paid: { on: "2026-11-25", reference: "EFT 0047719" },
  },
  // Moose Jaw campus and the hospital (net 45).
  {
    organisationId: "qvu-mj",
    department: "Continuing Education",
    from: "2026-09-01",
    to: "2026-09-30",
    sentOn: "2026-10-01",
  },
  {
    organisationId: "wrh",
    department: "Oncology Day Clinic",
    from: "2026-09-01",
    to: "2026-09-30",
    sentOn: "2026-10-01",
  },
  {
    organisationId: "wrh",
    department: "Volunteer Services",
    from: "2026-09-01",
    to: "2026-09-30",
    sentOn: "2026-10-01",
    paid: { on: "2026-10-30", reference: "JE-WRH-11820" },
  },
];

/** 09:30 local on a calendar day. */
function morningOf(day: string): Date {
  return new Date(startOfDayIn(day, ZONE).getTime() + 9.5 * 3_600_000);
}

/** Replays the sample history through the store's own commands. Returns the invoice ids created. */
export async function applySampleHistory(store: InvoicingReads & InvoicingWrites): Promise<number[]> {
  const created: number[] = [];
  for (const step of SAMPLE_HISTORY) {
    const options = await store.permitFilterOptions(step.organisationId);
    const department = options.departments.find((d) => d.name === step.department);
    if (!department) throw new Error(`Sample history: no department ${step.department}`);

    const permits = await store.matchingPermits(
      {
        organisationId: step.organisationId,
        departmentId: department.id,
        from: step.from,
        to: step.to,
        billing: "billable",
      },
      2_000,
    );
    if (permits.length === 0) continue;

    const sentAt = morningOf(step.sentOn);
    const meta = { organisationId: step.organisationId, actor: STAFF, now: sentAt };
    const { invoiceIds } = await store.draftInvoices({
      ...meta,
      now: new Date(sentAt.getTime() - 40 * 60_000),
      permitIds: permits.map((p) => p.id),
      groupBy: "department",
    });
    for (const invoiceId of invoiceIds) {
      await store.sendInvoice({ ...meta, invoiceId });
      if (step.paid) {
        await store.markInvoicePaid({
          ...meta,
          now: morningOf(step.paid.on),
          invoiceId,
          paidOn: step.paid.on,
          reference: step.paid.reference,
        });
      }
      created.push(invoiceId);
    }
  }
  return created;
}
