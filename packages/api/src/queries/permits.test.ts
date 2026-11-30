import { MemoryStore } from "@offstreet/domain";
import { TRPCError } from "@trpc/server";
import { describe, expect, it } from "vitest";
import { createContext } from "../context";
import { createCaller } from "../root";

const store = MemoryStore.withSampleData();
const caller = createCaller(createContext({ reads: store, writes: store }));

describe("permits queries", () => {
  it("defaults to billable permits, 50 a page", async () => {
    const page = await caller.permits.list({ filter: { organisationId: "qvu-main" } });
    expect(page.pageSize).toBe(50);
    expect(page.rows).toHaveLength(50);
    expect(page.rows.every((r) => r.status !== "voided" && r.invoiceId === null)).toBe(true);
  });

  it("rejects impossible dates and reversed ranges", async () => {
    await expect(
      caller.permits.list({ filter: { organisationId: "qvu-main", from: "2026-02-30" } }),
    ).rejects.toBeInstanceOf(TRPCError);
    await expect(
      caller.permits.list({ filter: { organisationId: "qvu-main", from: "2026-11-02", to: "2026-11-01" } }),
    ).rejects.toThrow(/from must be on or before to/);
  });

  it("caps select-all and says when it did", async () => {
    const everything = await caller.permits.matching({
      filter: { organisationId: "qvu-main", billing: "all" },
    });
    expect(everything.permits.length).toBeLessThanOrEqual(2_000);
    expect(everything.truncated).toBe(false);

    const november = await caller.permits.matching({
      filter: { organisationId: "qvu-main", from: "2026-11-01", to: "2026-11-30" },
    });
    const page = await caller.permits.list({
      filter: { organisationId: "qvu-main", from: "2026-11-01", to: "2026-11-30" },
    });
    expect(november.permits).toHaveLength(page.total);
  });

  it("lists organisations for the switcher", async () => {
    const orgs = await caller.organisations.list();
    expect(orgs.map((o) => o.invoicePrefix)).toEqual(["QVU", "QVM", "WRH"]);
  });

  it("returns filter options scoped to the organisation", async () => {
    const options = await caller.permits.filterOptions({ organisationId: "wrh" });
    expect(options.departments.map((d) => d.name)).toEqual(["Oncology Day Clinic", "Volunteer Services"]);
  });
});
