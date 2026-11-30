import { describe, expect, it } from "vitest";
import { bucketFor, buildAgingReport, type OpenInvoice } from "./aging";

const invoice = (
  id: number,
  dueOn: string,
  totalCents: number,
  dept = 1,
  issuedOn = "2026-09-01",
): OpenInvoice => ({
  id,
  number: `QVU-2026-${String(id).padStart(4, "0")}`,
  departmentId: dept,
  departmentName: dept === 1 ? "Athletics" : "Conference and Event Services",
  departmentKind: "internal",
  issuedOn,
  dueOn,
  totalCents,
});

describe("bucketFor", () => {
  it("treats due today as current and counts from the day after", () => {
    expect(bucketFor(-5)).toBe("current");
    expect(bucketFor(0)).toBe("current");
    expect(bucketFor(1)).toBe("d1_30");
    expect(bucketFor(30)).toBe("d1_30");
    expect(bucketFor(31)).toBe("d31_60");
    expect(bucketFor(60)).toBe("d31_60");
    expect(bucketFor(61)).toBe("d61_90");
    expect(bucketFor(91)).toBe("d90_plus");
  });
});

describe("buildAgingReport", () => {
  const open = [
    invoice(1, "2026-12-30", 123000), // current
    invoice(2, "2026-11-30", 5000), // due today: current
    invoice(3, "2026-11-01", 104725, 2), // 29 days
    invoice(4, "2026-10-16", 82050, 2), // 45 days
    invoice(5, "2026-08-01", 1200), // 121 days
    invoice(6, "2026-12-31", 9999, 1, "2026-12-01"), // issued after as-of: ignored
  ];
  const report = buildAgingReport(open, "2026-11-30");

  it("totals each bucket and the open and overdue amounts", () => {
    expect(report.totals).toEqual({
      current: 128000,
      d1_30: 104725,
      d31_60: 82050,
      d61_90: 0,
      d90_plus: 1200,
      open: 315975,
      overdue: 187975,
    });
    expect(report.openCount).toBe(5);
  });

  it("rolls up by department, most overdue exposure first", () => {
    expect(report.departments.map((d) => [d.departmentName, d.open, d.invoices])).toEqual([
      ["Conference and Event Services", 186775, 2],
      ["Athletics", 129200, 3],
    ]);
  });

  it("lists overdue invoices, oldest first, with days overdue", () => {
    expect(report.overdue.map((i) => [i.number, i.daysOverdue, i.bucket])).toEqual([
      ["QVU-2026-0005", 121, "d90_plus"],
      ["QVU-2026-0004", 45, "d31_60"],
      ["QVU-2026-0003", 29, "d1_30"],
    ]);
  });

  it("can be run for an earlier date", () => {
    const earlier = buildAgingReport(open, "2026-10-20");
    expect(earlier.totals.d1_30).toBe(82050); // invoice 4, 4 days late then
    expect(earlier.overdue.map((i) => i.id)).toEqual([5, 4]);
  });
});
