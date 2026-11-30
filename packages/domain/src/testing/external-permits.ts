import type { InvoicingReads } from "../ports";

/**
 * A reference code of an external organiser that still has `count` billable
 * permits, or null. The in-memory store always has one. A shared MySQL demo
 * database may not, once someone has billed every external event (for
 * example in a live card-payment demo); tests then skip rather than fail.
 */
export async function externalCodeWithBillable(
  reads: InvoicingReads,
  organisationId: string,
  count: number,
): Promise<string | null> {
  const options = await reads.permitFilterOptions(organisationId);
  const external = new Set(options.departments.filter((d) => d.kind === "external").map((d) => d.id));
  for (const code of options.referenceCodes.filter((r) => external.has(r.departmentId))) {
    const page = await reads.listPermits(
      { organisationId, referenceCodeId: code.id, billing: "billable" },
      1,
      count,
    );
    if (page.rows.length >= count) return code.code;
  }
  return null;
}

export const NO_EXTERNAL_PERMITS =
  "no external organiser has billable permits left in this database (run db:seed)";
