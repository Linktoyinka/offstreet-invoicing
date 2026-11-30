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
  });

  // Zones with daylight saving. Offsets are not hard-coded: provincial rules
  // change and tz data differs between machines (CI's ICU data already
  // disagreed with a hard-coded Winnipeg offset). What must hold is that the
  // returned instant is the first moment of that local day.
  it.each([
    ["America/Winnipeg", "2026-07-01"],
    ["America/Winnipeg", "2026-11-30"],
    ["America/Toronto", "2026-03-08"],
    ["America/Toronto", "2026-11-01"],
    ["America/Vancouver", "2026-12-31"],
  ])("finds the first moment of a day in %s on %s", (zone, day) => {
    const start = startOfDayIn(day, zone);
    expect(calendarDayIn(start, zone)).toBe(day);
    expect(calendarDayIn(new Date(start.getTime() - 1), zone)).toBe(addCalendarDays(day, -1));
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
