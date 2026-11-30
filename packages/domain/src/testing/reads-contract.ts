import { describe, expect, it } from "vitest";
import type { InvoicingReads } from "../ports";
import type { PermitFilter } from "../read-models";
import { buildSampleData } from "../sample-data";
import { calendarDayIn } from "../time";

/**
 * Behaviour every `InvoicingReads` implementation must share, checked
 * against the sample dataset. The in-memory store runs it in unit tests;
 * the MySQL store runs it in the opt-in integration test after `db:seed`.
 *
 * Expectations avoid the billable/invoiced split, which changes as invoices
 * are drafted, and use counts that only the seed can change.
 */
export function describeReadsContract(name: string, getReads: () => InvoicingReads) {
  const data = buildSampleData();
  const ORG = "qvu-main";
  const TZ = "America/Regina";
  const orgPermits = data.permits.filter((p) => p.organisationId === ORG);
  const all: PermitFilter = { organisationId: ORG, billing: "all" };

  const departmentOf = (referenceCodeId: number) => {
    const reference = data.referenceCodes.find((r) => r.id === referenceCodeId)!;
    return data.ledgerCodes.find((l) => l.id === reference.ledgerCodeId)!.departmentId;
  };

  describe(`${name}: reads contract`, () => {
    it("lists organisations by name, then site", async () => {
      const orgs = await getReads().listOrganisations();
      expect(orgs.map((o) => `${o.name} / ${o.site}`)).toEqual([
        "Qu'Appelle Valley University / Main campus",
        "Qu'Appelle Valley University / Moose Jaw campus",
        "Wascana Regional Hospital / Visitor and staff parking",
      ]);
      expect(orgs[0]).toMatchObject({ invoicePrefix: "QVU", timezone: TZ, paymentTermsDays: 30 });
    });

    it("builds filter options for one organisation only", async () => {
      const options = await getReads().permitFilterOptions(ORG);
      expect(options.departments.map((d) => d.name)).toEqual(
        data.departments
          .filter((d) => d.organisationId === ORG)
          .map((d) => d.name)
          .sort((a, b) => a.localeCompare(b)),
      );
      expect(options.referenceCodes).toHaveLength(
        data.referenceCodes.filter((r) => r.organisationId === ORG).length,
      );
      const athletics = options.departments.find((d) => d.name === "Athletics")!;
      expect(
        options.referenceCodes.filter((r) => r.departmentId === athletics.id).map((r) => r.code),
      ).toEqual(["ATH-HOMECOMING", "ATH-OFFICIALS", "ATH-RECRUIT"]);
      expect(options.firstDay).toBe("2026-09-01");
      expect(options.lastDay).toBe("2026-11-29");
    });

    it("pages newest first with totals across all pages", async () => {
      const reads = getReads();
      const first = await reads.listPermits(all, 1, 25);
      const second = await reads.listPermits(all, 2, 25);

      expect(first.total).toBe(orgPermits.length);
      expect(first.totalAmountCents).toBe(orgPermits.reduce((sum, p) => sum + p.amountCents, 0));
      expect(first.rows).toHaveLength(25);
      const starts = [...first.rows, ...second.rows].map((r) => r.startsAt.getTime());
      expect(starts).toEqual([...starts].sort((a, b) => b - a));
      expect(new Set([...first.rows, ...second.rows].map((r) => r.id)).size).toBe(50);
    });

    it("joins reference code, ledger code, department and event onto each row", async () => {
      const page = await getReads().listPermits({ ...all, from: "2026-10-17", to: "2026-10-17" }, 1, 200);
      const openHouse = page.rows.filter((r) => r.referenceCode === "ADM-OPENHOUSE");
      expect(openHouse.length).toBeGreaterThan(0);
      expect(openHouse[0]).toMatchObject({
        ledgerCode: "1-11020-6115",
        departmentName: "Admissions and Recruitment",
        eventName: "Fall Open House",
        permitType: "event",
      });
    });

    it("filters by local calendar days, inclusive", async () => {
      const page = await getReads().listPermits({ ...all, from: "2026-10-01", to: "2026-10-31" }, 1, 1);
      const expected = orgPermits.filter((p) => calendarDayIn(p.startsAt, TZ).startsWith("2026-10"));
      expect(page.total).toBe(expected.length);
      expect(page.totalAmountCents).toBe(expected.reduce((sum, p) => sum + p.amountCents, 0));
    });

    it("filters by department and by reference code", async () => {
      const reads = getReads();
      const athletics = data.departments.find((d) => d.organisationId === ORG && d.name === "Athletics")!;
      const byDepartment = await reads.listPermits({ ...all, departmentId: athletics.id }, 1, 1);
      expect(byDepartment.total).toBe(
        orgPermits.filter((p) => departmentOf(p.referenceCodeId) === athletics.id).length,
      );

      const recruit = data.referenceCodes.find((r) => r.code === "ATH-RECRUIT")!;
      const byCode = await reads.listPermits({ ...all, referenceCodeId: recruit.id }, 1, 500);
      expect(byCode.total).toBe(orgPermits.filter((p) => p.referenceCodeId === recruit.id).length);
      expect(byCode.rows.every((r) => r.referenceCode === "ATH-RECRUIT")).toBe(true);
    });

    it("counts voided permits", async () => {
      const page = await getReads().listPermits({ ...all, billing: "voided" }, 1, 1);
      expect(page.total).toBe(orgPermits.filter((p) => p.status === "voided").length);
    });

    it("searches plates by prefix, ignoring spaces and case, and confirmation numbers exactly", async () => {
      const reads = getReads();
      const sample = orgPermits.find((p) => p.region === "SK")!;
      const prefix = sample.plate.replace(" ", "").slice(0, 4).toLowerCase();

      const byPlate = await reads.listPermits({ ...all, search: prefix }, 1, 500);
      expect(byPlate.rows.map((r) => r.id)).toContain(sample.id);
      for (const row of byPlate.rows) {
        expect(row.plate.replace(/[\s-]/g, "").startsWith(prefix.toUpperCase())).toBe(true);
      }

      const byConfirmation = await reads.listPermits({ ...all, search: sample.confirmationNumber }, 1, 10);
      expect(byConfirmation.rows.map((r) => r.id)).toEqual([sample.id]);
    });

    it("returns ids and amounts of every match for select-all, capped by the limit", async () => {
      const reads = getReads();
      const filter: PermitFilter = { ...all, from: "2026-11-01", to: "2026-11-30" };
      const page = await reads.listPermits(filter, 1, 1);
      const everything = await reads.matchingPermits(filter, 10_000);
      expect(everything).toHaveLength(page.total);
      expect(everything.reduce((sum, p) => sum + p.amountCents, 0)).toBe(page.totalAmountCents);
      expect(await reads.matchingPermits(filter, 5)).toHaveLength(5);
    });

    it("returns nothing for an unknown organisation", async () => {
      const page = await getReads().listPermits({ organisationId: "nope", billing: "all" }, 1, 10);
      expect(page).toMatchObject({ total: 0, totalAmountCents: 0, rows: [] });
    });
  });
}
