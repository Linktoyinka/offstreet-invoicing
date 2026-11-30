"use client";

import { calendarDayIn, formatCents, invoiceLabel, type InvoiceStatus } from "@offstreet/domain";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useOrganisation } from "@/components/shell/organisation";
import { formatCalendarDay, plural } from "@/lib/format";
import { useTRPC } from "@/trpc/client";
import { InvoicesEmpty } from "./invoices-empty";
import { InvoiceStatusText, statusLabels } from "./status";

const STATUSES: InvoiceStatus[] = ["draft", "sent", "paid", "void"];
const PAGE_SIZE = 25;

export function InvoiceList() {
  const { current: org } = useOrganisation();
  const trpc = useTRPC();
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();

  const statusParam = params.get("status") as InvoiceStatus | null;
  const status = statusParam && STATUSES.includes(statusParam) ? statusParam : undefined;
  const page = Math.max(1, Number(params.get("page")) || 1);
  const drafted = Number(params.get("drafted")) || 0;

  const list = useQuery({
    ...trpc.invoices.list.queryOptions(
      { organisationId: org?.id ?? "", ...(status ? { status } : {}), page, pageSize: PAGE_SIZE },
      { enabled: Boolean(org) },
    ),
    placeholderData: keepPreviousData,
  });

  function go(next: { status?: InvoiceStatus; page?: number }) {
    const query = new URLSearchParams();
    if (next.status) query.set("status", next.status);
    if (next.page && next.page > 1) query.set("page", String(next.page));
    const qs = query.toString();
    router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
  }

  if (!org || list.isPending) {
    return (
      <div className="rounded-lg border border-neutral-100 bg-white p-6" aria-busy="true">
        <span className="sr-only">Loading invoices</span>
        <span className="block h-4 w-1/3 rounded bg-neutral-100" />
        <span className="mt-3 block h-4 w-1/2 rounded bg-neutral-100" />
      </div>
    );
  }
  if (list.isError) {
    return (
      <div role="alert" className="rounded-lg border border-neutral-100 bg-white px-5 py-10">
        <p className="font-bold">Invoices could not be loaded.</p>
        <button
          type="button"
          onClick={() => list.refetch()}
          className="mt-3 min-h-10 rounded-md border border-neutral-300 px-4 font-semibold hover:bg-neutral-50"
        >
          Try again
        </button>
      </div>
    );
  }

  const { counts, rows, total } = list.data;
  const everything = STATUSES.reduce((sum, s) => sum + counts[s], 0);
  if (everything === 0) {
    return (
      <section aria-label="Invoices" className="rounded-lg border border-neutral-100 bg-white">
        <InvoicesEmpty />
      </section>
    );
  }

  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const today = calendarDayIn(new Date(), org.timezone);
  return (
    <>
      {drafted > 0 && (
        <p role="status" className="mb-3 rounded-md bg-primary-100 px-4 py-2.5 text-neutral-900">
          {plural(drafted, "draft invoice")} created. Review each one before sending.
        </p>
      )}

      <nav aria-label="Invoice status" className="mb-3 flex flex-wrap gap-1 border-b border-neutral-100">
        {[undefined, ...STATUSES].map((s) => {
          const active = s === status;
          const count = s ? counts[s] : everything;
          return (
            <button
              key={s ?? "all"}
              type="button"
              aria-current={active ? "page" : undefined}
              onClick={() => go({ status: s })}
              className={`-mb-px min-h-10 border-b-2 px-3 font-semibold ${
                active
                  ? "border-primary-600 text-primary-700"
                  : "border-transparent text-neutral-700 hover:text-neutral-900"
              }`}
            >
              {s ? statusLabels[s] : "All"}{" "}
              <span className="font-mono text-xs text-neutral-500">{count}</span>
            </button>
          );
        })}
      </nav>

      <section
        aria-label="Invoices"
        className="overflow-hidden rounded-lg border border-neutral-100 bg-white"
      >
        <div className={`relative overflow-x-auto ${list.isPlaceholderData ? "opacity-60" : ""}`}>
          <table className="w-full min-w-[48rem] text-left">
            <caption className="sr-only">
              {status ? statusLabels[status] : "All"} invoices, newest first
            </caption>
            <thead className="border-b border-neutral-100 bg-neutral-50 text-xs text-neutral-500">
              <tr>
                <th scope="col" className="py-2.5 pr-3 pl-4 font-semibold">
                  Invoice
                </th>
                <th scope="col" className="px-3 py-2.5 font-semibold">
                  Billed to
                </th>
                <th scope="col" className="px-3 py-2.5 font-semibold">
                  Ledger code
                </th>
                <th scope="col" className="px-3 py-2.5 font-semibold">
                  Service period
                </th>
                <th scope="col" className="px-3 py-2.5 text-right font-semibold">
                  Permits
                </th>
                <th scope="col" className="px-3 py-2.5 text-right font-semibold">
                  Amount
                </th>
                <th scope="col" className="px-3 py-2.5 font-semibold">
                  Due
                </th>
                <th scope="col" className="py-2.5 pr-4 pl-3 font-semibold">
                  Status
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.length === 0 && (
                <tr>
                  <td colSpan={8} className="px-4 py-10 text-neutral-500">
                    No {status ? statusLabels[status].toLowerCase() : ""} invoices.
                  </td>
                </tr>
              )}
              {rows.map((row) => (
                <tr key={row.id} className="border-b border-neutral-100 last:border-b-0 hover:bg-neutral-50">
                  <td className="py-2.5 pr-3 pl-4 whitespace-nowrap">
                    <Link
                      href={`/invoices/${row.id}`}
                      className="font-mono font-medium text-accent-600 underline-offset-2 hover:underline"
                    >
                      {invoiceLabel(row)}
                    </Link>
                  </td>
                  <td className="px-3 py-2.5">
                    {row.departmentName}
                    {row.departmentKind === "external" && (
                      <span className="block text-xs text-neutral-500">External organiser</span>
                    )}
                  </td>
                  <td className="px-3 py-2.5 font-mono whitespace-nowrap">{row.ledgerCode ?? "Several"}</td>
                  <td className="px-3 py-2.5 whitespace-nowrap">
                    {formatCalendarDay(row.periodStart)} to {formatCalendarDay(row.periodEnd)}
                  </td>
                  <td className="px-3 py-2.5 text-right font-mono">{row.lineCount}</td>
                  <td className="px-3 py-2.5 text-right font-mono whitespace-nowrap">
                    {formatCents(row.totalCents, org.currency)}
                  </td>
                  <td className="px-3 py-2.5 whitespace-nowrap">
                    {row.dueOn ? (
                      formatCalendarDay(row.dueOn)
                    ) : (
                      <span className="text-neutral-500">Not sent</span>
                    )}
                  </td>
                  <td className="py-2.5 pr-4 pl-3">
                    <InvoiceStatusText
                      status={row.status}
                      overdue={row.status === "sent" && row.dueOn !== null && row.dueOn < today}
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {total > PAGE_SIZE && (
          <nav
            aria-label="Pages"
            className="flex items-center justify-between border-t border-neutral-100 px-4 py-3"
          >
            <p className="text-neutral-500">
              Page {page} of {pageCount}
            </p>
            <div className="flex gap-2">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => go({ status, page: page - 1 })}
                className="min-h-10 rounded-md border border-neutral-300 px-4 font-semibold disabled:opacity-50"
              >
                Previous
              </button>
              <button
                type="button"
                disabled={page >= pageCount}
                onClick={() => go({ status, page: page + 1 })}
                className="min-h-10 rounded-md border border-neutral-300 px-4 font-semibold disabled:opacity-50"
              >
                Next
              </button>
            </div>
          </nav>
        )}
      </section>
    </>
  );
}
