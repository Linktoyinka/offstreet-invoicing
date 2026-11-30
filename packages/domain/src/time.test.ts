import { describe, expect, it } from "vitest";
import { addCalendarDays, calendarDayIn, daysBetween, isCalendarDay, startOfDayIn } from "./time";

describe("calendar days", () => {
  it("validates real dates only", () => {
    expect(isCalendarDay("2026-11-30")).toBe(true);
    expect(isCalendarDay("2026-02-29")).toBe(false);
    expect(isCalendarDay("2026-13-01")).toBe(false);
    expect(isCalendarDay("30/11/2026")).toBe(false);
  });

  it("finds the local day of an instant", () => {
    // 03:30 UTC on 1 Dec is still 30 Nov in Regina (UTC-6).
    expect(calendarDayIn(new Date("2026-12-01T03:30:00Z"), "America/Regina")).toBe("2026-11-30");
    expect(calendarDayIn(new Date("2026-12-01T06:00:00Z"), "America/Regina")).toBe("2026-12-01");
  });

  it("finds when a local day starts in UTC", () => {
    expect(startOfDayIn("2026-11-30", "America/Regina").toISOString()).toBe("2026-11-30T06:00:00.000Z");
    // Winnipeg observes DST: UTC-5 in summer, UTC-6 in winter.
    expect(startOfDayIn("2026-07-01", "America/Winnipeg").toISOString()).toBe("2026-07-01T05:00:00.000Z");
    expect(startOfDayIn("2026-11-30", "America/Winnipeg").toISOString()).toBe("2026-11-30T06:00:00.000Z");
  });

  it("adds days across month and year ends", () => {
    expect(addCalendarDays("2026-11-30", 1)).toBe("2026-12-01");
    expect(addCalendarDays("2026-12-31", 30)).toBe("2027-01-30");
    expect(daysBetween("2026-10-31", "2026-11-30")).toBe(30);
    expect(daysBetween("2026-11-30", "2026-10-31")).toBe(-30);
  });
});

describe("monthRange", () => {
  it("returns this month, last month and months across a year end", async () => {
    const { monthRange } = await import("./time");
    expect(monthRange("2026-11-30")).toEqual({ from: "2026-11-01", to: "2026-11-30" });
    expect(monthRange("2026-11-30", -1)).toEqual({ from: "2026-10-01", to: "2026-10-31" });
    expect(monthRange("2026-03-15", -1)).toEqual({ from: "2026-02-01", to: "2026-02-28" });
    expect(monthRange("2026-01-10", -1)).toEqual({ from: "2025-12-01", to: "2025-12-31" });
  });
});
