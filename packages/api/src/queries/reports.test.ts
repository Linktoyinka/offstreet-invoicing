import { MemoryStore } from "@offstreet/domain";
import { beforeAll, describe, expect, it } from "vitest";
import { createContext } from "../context";
import { createCaller } from "../root";

let caller: ReturnType<typeof createCaller>;

beforeAll(async () => {
  const store = await MemoryStore.withSampleHistory();
  caller = createCaller(
    createContext({ reads: store, writes: store, now: () => new Date("2026-11-30T18:00:00.000Z") }),
  );
});

describe("reports.aging", () => {
  it("defaults to today in the organisation's time zone", async () => {
    const report = await caller.reports.aging({ organisationId: "qvu-main" });
    expect(report.asOf).toBe("2026-11-30");
    expect(report.currency).toBe("CAD");
    expect(report.openCount).toBe(3);
    expect(report.totals.overdue).toBe(report.totals.open);
    // Largest overdue exposure first.
    const overdue = report.departments.map((d) => d.open - d.current);
    expect(overdue).toEqual([...overdue].sort((a, b) => b - a));
    expect(report.departments.map((d) => d.departmentName).sort()).toEqual([
      "Alumni and Advancement",
      "Conference and Event Services",
      "Facilities Management",
    ]);
  });

  it("re-runs for an earlier day", async () => {
    // On 20 October only the mid-September invoice was overdue (4 days).
    const report = await caller.reports.aging({ organisationId: "qvu-main", asOf: "2026-10-20" });
    expect(report.overdue.map((i) => [i.number, i.daysOverdue])).toEqual([["QVU-2026-0002", 4]]);
    expect(report.totals.current).toBeGreaterThan(0);
  });

  it("rejects unknown organisations and bad dates", async () => {
    await expect(caller.reports.aging({ organisationId: "nope" })).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
    await expect(
      caller.reports.aging({ organisationId: "qvu-main", asOf: "2026-02-30" }),
    ).rejects.toMatchObject({
      code: "BAD_REQUEST",
    });
  });
});
