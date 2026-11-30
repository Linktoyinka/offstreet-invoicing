import { describe, expect, it } from "vitest";
import { parseParams, resolvePeriod, toSearchParams } from "./filters";

describe("permit list URL params", () => {
  it("defaults to billable permits from last month, page 1", () => {
    expect(parseParams(new URLSearchParams())).toEqual({
      departmentId: undefined,
      referenceCodeId: undefined,
      period: "last-month",
      from: undefined,
      to: undefined,
      billing: "billable",
      search: undefined,
      page: 1,
    });
  });

  it("round-trips a full filter and leaves defaults out of the URL", () => {
    const params = parseParams(
      new URLSearchParams(
        "department=4&code=12&period=custom&from=2026-10-01&to=2026-10-15&show=all&q=640&page=3",
      ),
    );
    expect(toSearchParams(params).toString()).toBe(
      "department=4&code=12&period=custom&from=2026-10-01&to=2026-10-15&show=all&q=640&page=3",
    );
    expect(toSearchParams(parseParams(new URLSearchParams())).toString()).toBe("");
  });

  it("ignores malformed values instead of failing", () => {
    const params = parseParams(
      new URLSearchParams("department=abc&period=yearly&from=2026-02-30&show=paid&page=-2"),
    );
    expect(params).toMatchObject({
      departmentId: undefined,
      period: "last-month",
      from: undefined,
      billing: "billable",
      page: 1,
    });
  });
});

describe("resolvePeriod", () => {
  const base = parseParams(new URLSearchParams());

  it("resolves presets relative to today", () => {
    expect(resolvePeriod(base, "2026-11-30")).toEqual({ from: "2026-10-01", to: "2026-10-31" });
    expect(resolvePeriod({ ...base, period: "this-month" }, "2026-11-30")).toEqual({
      from: "2026-11-01",
      to: "2026-11-30",
    });
    expect(resolvePeriod({ ...base, period: "last-90-days" }, "2026-11-30")).toEqual({
      from: "2026-09-02",
      to: "2026-11-30",
    });
    expect(resolvePeriod({ ...base, period: "all" }, "2026-11-30")).toEqual({});
  });

  it("swaps a reversed custom range rather than showing nothing", () => {
    expect(
      resolvePeriod({ ...base, period: "custom", from: "2026-11-10", to: "2026-11-01" }, "2026-11-30"),
    ).toEqual({
      from: "2026-11-01",
      to: "2026-11-10",
    });
  });
});
