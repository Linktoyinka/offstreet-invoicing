"use client";

import {
  AGING_BUCKETS,
  calendarDayIn,
  formatCents,
  isCalendarDay,
  type AgingBucket,
} from "@offstreet/domain";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useId } from "react";
import { useOrganisation } from "@/components/shell/organisation";
import { formatCalendarDay, plural } from "@/lib/format";
import { useTRPC } from "@/trpc/client";

/** Green while current, through amber to deep red as invoices age. */
const bucketColours: Record<AgingBucket, string> = {
  current: "#008553",
  d1_30: "#b7791f",
  d31_60: "#c2410c",
  d61_90: "#b91c1c",
  d90_plus: "#7f1d1d",
};

export function AgingReportView() {
  const { current: org } = useOrganisation();
  const trpc = useTRPC();
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const dateId = useId();

  const asOfParam = params.get("asOf");
  const asOf = asOfParam && isCalendarDay(asOfParam) ? asOfParam : undefined;
  const report = useQuery({
    ...trpc.reports.aging.queryOptions(
      { organisationId: org?.id ?? "", ...(asOf ? { asOf } : {}) },
      { enabled: Boolean(org) },
    ),
    placeholderData: keepPreviousData,
  });

  if (!org || report.isPending) {
    return (
      <div aria-busy="true" className="rounded-lg border border-neutral-100 bg-white p-6">
        <span className="sr-only">Loading report</span>
        <span className="block h-4 w-1/3 rounded bg-neutral-100" />
        <span className="mt-3 block h-10 rounded bg-neutral-100" />
      </div>
    );
  }
  if (report.isError) {
    return (
      <p role="alert" className="rounded-lg border border-neutral-100 bg-white px-5 py-8">
        The aging report could not be loaded.
      </p>
    );
  }

  const data = report.data;
  const money = (cents: number) => formatCents(cents, data.currency);
  const today = calendarDayIn(new Date(), org.timezone);

  return (
    <div className={report.isPlaceholderData ? "opacity-60" : undefined}>
      <div className="flex flex-wrap items-end justify-between gap-4 rounded-lg border border-neutral-100 bg-white p-5">
        <div className="min-w-0">
          <p className="text-neutral-700">
            As of {formatCalendarDay(data.asOf)}, {org.name} has{" "}
            <span className="font-mono font-medium text-neutral-900">{money(data.totals.open)}</span> open
            across {plural(data.openCount, "invoice")}
            {data.totals.overdue > 0 ? (
              <>
                , of which{" "}
                <span className="font-mono font-medium text-red-700">{money(data.totals.overdue)}</span> is
                past due.
              </>
            ) : (
              ". Nothing is past due."
            )}
          </p>
        </div>
        <div>
          <label htmlFor={dateId} className="block text-xs font-semibold text-neutral-700">
            As of
          </label>
          <input
            id={dateId}
            type="date"
            value={data.asOf}
            max={today}
            onChange={(e) => {
              const value = e.target.value;
              router.replace(value && value !== today ? `${pathname}?asOf=${value}` : pathname, {
                scroll: false,
              });
            }}
            className="mt-1 block min-h-10 rounded-md border border-neutral-300 bg-white px-2.5 font-mono"
          />
        </div>

        {data.totals.open > 0 && (
          <div className="w-full">
            <div className="flex h-3 w-full overflow-hidden rounded-full bg-neutral-100" aria-hidden="true">
              {AGING_BUCKETS.map((b) =>
                data.totals[b.key] > 0 ? (
                  <span
                    key={b.key}
                    style={{
                      width: `${(data.totals[b.key] / data.totals.open) * 100}%`,
                      background: bucketColours[b.key],
                    }}
                  />
                ) : null,
              )}
            </div>
            <ul className="mt-3 grid grid-cols-2 gap-x-6 gap-y-2 sm:grid-cols-5">
              {AGING_BUCKETS.map((b) => (
                <li key={b.key} className="flex items-start gap-2">
                  <span
                    className="mt-1 size-2.5 shrink-0 rounded-sm"
                    style={{ background: bucketColours[b.key] }}
                    aria-hidden="true"
                  />
                  <span>
                    <span className="block text-xs text-neutral-500">{b.label}</span>
                    <span className="block font-mono">{money(data.totals[b.key])}</span>
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>

      <section aria-labelledby="by-department" className="mt-6">
        <h2 id="by-department" className="font-bold">
          By department
        </h2>
        {data.departments.length === 0 ? (
          <p className="mt-2 rounded-lg border border-neutral-100 bg-white px-5 py-8 text-neutral-700">
            No open invoices on this date. Sent invoices appear here until they are marked paid.
          </p>
        ) : (
          <div
            tabIndex={0}
            role="region"
            aria-label="Open amounts by department, scrolls sideways"
            className="relative mt-2 overflow-x-auto rounded-lg border border-neutral-100 bg-white"
          >
            <table className="w-full min-w-[52rem] text-left">
              <caption className="sr-only">Open amounts by department and age, as of {data.asOf}</caption>
              <thead className="border-b border-neutral-100 bg-neutral-50 text-xs text-neutral-500">
                <tr>
                  <th scope="col" className="py-2.5 pr-3 pl-4 font-semibold">
                    Billed to
                  </th>
                  {AGING_BUCKETS.map((b) => (
                    <th key={b.key} scope="col" className="px-3 py-2.5 text-right font-semibold">
                      {b.label}
                    </th>
                  ))}
                  <th scope="col" className="py-2.5 pr-4 pl-3 text-right font-semibold">
                    Open
                  </th>
                </tr>
              </thead>
              <tbody>
                {data.departments.map((d) => (
                  <tr key={d.departmentId} className="border-b border-neutral-100">
                    <th scope="row" className="py-2.5 pr-3 pl-4 text-left font-normal">
                      <span className="block font-semibold">{d.departmentName}</span>
                      <span className="block text-xs text-neutral-500">
                        {plural(d.invoices, "invoice")}
                        {d.departmentKind === "external" ? " · external" : ""}
                      </span>
                    </th>
                    {AGING_BUCKETS.map((b) => (
                      <td
                        key={b.key}
                        className={`px-3 py-2.5 text-right font-mono ${d[b.key] ? "" : "text-neutral-500"}`}
                      >
                        {d[b.key] ? money(d[b.key]) : "0.00"}
                      </td>
                    ))}
                    <td className="py-2.5 pr-4 pl-3 text-right font-mono font-medium">{money(d.open)}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr>
                  <th scope="row" className="py-2.5 pr-3 pl-4 text-left font-bold">
                    Total
                  </th>
                  {AGING_BUCKETS.map((b) => (
                    <td key={b.key} className="px-3 py-2.5 text-right font-mono font-medium">
                      {money(data.totals[b.key])}
                    </td>
                  ))}
                  <td className="py-2.5 pr-4 pl-3 text-right font-mono font-bold">
                    {money(data.totals.open)}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </section>

      {data.overdue.length > 0 && (
        <section aria-labelledby="overdue-heading" className="mt-6">
          <h2 id="overdue-heading" className="font-bold">
            Past due, oldest first
          </h2>
          <div className="relative mt-2 overflow-x-auto rounded-lg border border-neutral-100 bg-white">
            <table className="w-full min-w-[40rem] text-left">
              <caption className="sr-only">Overdue invoices</caption>
              <thead className="border-b border-neutral-100 bg-neutral-50 text-xs text-neutral-500">
                <tr>
                  <th scope="col" className="py-2.5 pr-3 pl-4 font-semibold">
                    Invoice
                  </th>
                  <th scope="col" className="px-3 py-2.5 font-semibold">
                    Billed to
                  </th>
                  <th scope="col" className="px-3 py-2.5 font-semibold">
                    Due
                  </th>
                  <th scope="col" className="px-3 py-2.5 text-right font-semibold">
                    Days late
                  </th>
                  <th scope="col" className="py-2.5 pr-4 pl-3 text-right font-semibold">
                    Amount
                  </th>
                </tr>
              </thead>
              <tbody>
                {data.overdue.map((i) => (
                  <tr key={i.id} className="border-b border-neutral-100 last:border-b-0">
                    <td className="py-2.5 pr-3 pl-4 whitespace-nowrap">
                      <Link
                        href={`/invoices/${i.id}`}
                        className="font-mono font-medium text-accent-600 underline-offset-2 hover:underline"
                      >
                        {i.number}
                      </Link>
                    </td>
                    <td className="px-3 py-2.5">{i.departmentName}</td>
                    <td className="px-3 py-2.5 whitespace-nowrap">{formatCalendarDay(i.dueOn)}</td>
                    <td className="px-3 py-2.5 text-right font-mono">{i.daysOverdue}</td>
                    <td className="py-2.5 pr-4 pl-3 text-right font-mono">{money(i.totalCents)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}
