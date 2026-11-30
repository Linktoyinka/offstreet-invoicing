import type { PermitType } from "@offstreet/domain";

export const permitTypeLabel: Record<PermitType, string> = {
  daily_visitor: "Daily visitor",
  event: "Event",
  multi_day: "Multi-day",
  contractor: "Contractor",
};

const cache = new Map<string, Intl.DateTimeFormat>();

function formatter(timeZone: string, options: Intl.DateTimeFormatOptions): Intl.DateTimeFormat {
  const key = `${timeZone}|${JSON.stringify(options)}`;
  let f = cache.get(key);
  if (!f) {
    f = new Intl.DateTimeFormat("en-CA", { timeZone, ...options });
    cache.set(key, f);
  }
  return f;
}

/** "Tue 17 Nov" */
export function formatDay(date: Date, timeZone: string): string {
  return formatter(timeZone, { weekday: "short", day: "numeric", month: "short" }).format(date);
}

/** "9:15 a.m." */
export function formatTime(date: Date, timeZone: string): string {
  return formatter(timeZone, { hour: "numeric", minute: "2-digit" }).format(date);
}

/** "17 Nov 2026" from a calendar day string. */
export function formatCalendarDay(day: string): string {
  return formatter("UTC", { day: "numeric", month: "short", year: "numeric" }).format(
    new Date(`${day}T00:00:00Z`),
  );
}

/** Plural helper: `plural(1, "permit")` is "1 permit". */
export function plural(count: number, noun: string, pluralNoun = `${noun}s`): string {
  return `${count.toLocaleString("en-CA")} ${count === 1 ? noun : pluralNoun}`;
}
