"use client";

import {
  calendarDayIn,
  formatCents,
  type Organisation,
  type PermitBillingFilter,
  type PermitFilter,
  type PermitRow,
} from "@offstreet/domain";
import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useId, useMemo, useReducer, useRef, useState, type ReactNode } from "react";
import { useOrganisation } from "@/components/shell/organisation";
import { formatCalendarDay, formatDay, formatTime, permitTypeLabel, plural } from "@/lib/format";
import { useTRPC } from "@/trpc/client";
import {
  billingLabels,
  parseParams,
  periodLabels,
  resolvePeriod,
  toSearchParams,
  type Period,
  type PermitListParams,
} from "./filters";
import {
  emptySelection,
  pageSelectionState,
  selectionReducer,
  selectionTotal,
  type Selection,
} from "./selection";

const PAGE_SIZE = 50;

/** Permit list with URL-backed filters and a selection that survives paging. */
export function PermitList({
  selectionActions,
}: {
  selectionActions?: (props: SelectionActionsProps) => ReactNode;
}) {
  const { current: org } = useOrganisation();
  const searchParams = useSearchParams();
  const params = useMemo(() => parseParams(new URLSearchParams(searchParams.toString())), [searchParams]);

  if (!org) return <ListSkeleton />;

  // Changing organisation or any filter starts a fresh selection; paging keeps it.
  const selectionKey = `${org.id}|${toSearchParams({ ...params, page: 1 }).toString()}`;
  return <PermitListBody key={selectionKey} org={org} params={params} selectionActions={selectionActions} />;
}

export interface SelectionActionsProps {
  organisation: Organisation;
  selection: Selection;
  clearSelection: () => void;
}

function PermitListBody({
  org,
  params,
  selectionActions,
}: {
  org: Organisation;
  params: PermitListParams;
  selectionActions?: (props: SelectionActionsProps) => ReactNode;
}) {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const router = useRouter();
  const pathname = usePathname();
  const [selection, dispatch] = useReducer(selectionReducer, emptySelection);

  const today = calendarDayIn(new Date(), org.timezone);
  const range = resolvePeriod(params, today);
  const filter: PermitFilter = {
    organisationId: org.id,
    billing: params.billing,
    ...(params.departmentId ? { departmentId: params.departmentId } : {}),
    ...(params.referenceCodeId ? { referenceCodeId: params.referenceCodeId } : {}),
    ...(range.from ? { from: range.from } : {}),
    ...(range.to ? { to: range.to } : {}),
    ...(params.search ? { search: params.search } : {}),
  };

  const options = useQuery({
    ...trpc.permits.filterOptions.queryOptions({ organisationId: org.id }),
    staleTime: 5 * 60_000,
  });
  const list = useQuery({
    ...trpc.permits.list.queryOptions({ filter, page: params.page, pageSize: PAGE_SIZE }),
    placeholderData: keepPreviousData,
  });

  function update(patch: Partial<PermitListParams>) {
    const next = { ...params, page: 1, ...patch };
    const query = toSearchParams(next).toString();
    router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
  }

  const rows = list.data?.rows ?? [];
  const selectableOnPage = rows.filter(isSelectable);
  const pageState = pageSelectionState(
    selection,
    selectableOnPage.map((r) => r.id),
  );
  const total = list.data?.total ?? 0;
  const [selectingAll, setSelectingAll] = useState(false);
  const [selectAllNote, setSelectAllNote] = useState<string | null>(null);

  async function selectAllMatching() {
    setSelectingAll(true);
    setSelectAllNote(null);
    try {
      const result = await queryClient.fetchQuery(trpc.permits.matching.queryOptions({ filter }));
      dispatch({ type: "replace", permits: result.permits });
      if (result.truncated) {
        setSelectAllNote(
          `Selected the first ${plural(result.permits.length, "permit")}. Narrow the filters to bill the rest.`,
        );
      }
    } catch {
      setSelectAllNote("Could not select every matching permit. Try again.");
    } finally {
      setSelectingAll(false);
    }
  }

  const departments = options.data?.departments ?? [];
  const codes = (options.data?.referenceCodes ?? []).filter(
    (c) => !params.departmentId || c.departmentId === params.departmentId,
  );
  const canSelect = params.billing === "billable" || params.billing === "all";
  const firstShown = total === 0 ? 0 : (params.page - 1) * PAGE_SIZE + 1;
  const lastShown = Math.min(params.page * PAGE_SIZE, total);
  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE));

  return (
    <div className={selection.size > 0 ? "pb-28" : undefined}>
      <section aria-label="Filters" className="rounded-lg border border-neutral-100 bg-white p-4">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-[repeat(4,minmax(0,1fr))]">
          <Select
            label="Department"
            value={params.departmentId ? String(params.departmentId) : ""}
            onChange={(v) => update({ departmentId: v ? Number(v) : undefined, referenceCodeId: undefined })}
          >
            <option value="">All departments</option>
            {departments.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
                {d.kind === "external" ? " (external)" : ""}
              </option>
            ))}
          </Select>

          <Select
            label="Reference code"
            value={params.referenceCodeId ? String(params.referenceCodeId) : ""}
            onChange={(v) => update({ referenceCodeId: v ? Number(v) : undefined })}
          >
            <option value="">All codes</option>
            {codes.map((c) => (
              <option key={c.id} value={c.id}>
                {c.code}: {c.description}
              </option>
            ))}
          </Select>

          <Select
            label="Issued"
            value={params.period}
            onChange={(v) => {
              const period = v as Period;
              update(
                period === "custom"
                  ? { period, from: range.from ?? options.data?.firstDay ?? today, to: range.to ?? today }
                  : { period },
              );
            }}
          >
            {(Object.keys(periodLabels) as Period[]).map((p) => (
              <option key={p} value={p}>
                {periodLabels[p]}
              </option>
            ))}
          </Select>

          <SearchBox
            value={params.search ?? ""}
            onSearch={(search) => update({ search: search || undefined })}
          />

          {params.period === "custom" && (
            <div className="grid grid-cols-2 gap-3 sm:col-span-2 lg:col-span-2">
              <DateField
                label="From"
                value={params.from ?? ""}
                onChange={(from) => update({ from: from || undefined })}
              />
              <DateField
                label="To"
                value={params.to ?? ""}
                onChange={(to) => update({ to: to || undefined })}
              />
            </div>
          )}
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-neutral-100 pt-4">
          <BillingTabs value={params.billing} onChange={(billing) => update({ billing })} />
          <p className="text-neutral-700" aria-live="polite">
            {list.data ? (
              <>
                <span className="font-bold text-neutral-900">{plural(total, "permit")}</span>
                {" · "}
                <span className="font-mono">{formatCents(list.data.totalAmountCents, org.currency)}</span>
                {range.from && range.to && (
                  <span className="text-neutral-500">
                    {" · "}
                    {formatCalendarDay(range.from)} to {formatCalendarDay(range.to)}
                  </span>
                )}
              </>
            ) : (
              "Loading permits"
            )}
          </p>
        </div>
      </section>

      {canSelect && pageState === "all" && total > selectableOnPage.length && selection.size < total && (
        <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-md bg-primary-100 px-4 py-2.5 text-neutral-900">
          <span>All {plural(selectableOnPage.length, "billable permit")} on this page are selected.</span>
          <button
            type="button"
            onClick={selectAllMatching}
            disabled={selectingAll}
            className="min-h-10 font-bold text-primary-700 underline underline-offset-2 hover:text-primary-600 disabled:opacity-60"
          >
            {selectingAll ? "Selecting..." : `Select all ${plural(total, "matching permit")}`}
          </button>
        </div>
      )}
      {selectAllNote && (
        <p role="status" className="mt-2 text-neutral-700">
          {selectAllNote}
        </p>
      )}

      <section
        aria-labelledby="permit-table-caption"
        className="mt-3 overflow-hidden rounded-lg border border-neutral-100 bg-white"
      >
        {list.isError ? (
          <div className="px-5 py-10" role="alert">
            <p className="font-bold">The permit list could not be loaded.</p>
            <button
              type="button"
              onClick={() => list.refetch()}
              className="mt-3 min-h-10 rounded-md border border-neutral-300 px-4 font-semibold hover:bg-neutral-50"
            >
              Try again
            </button>
          </div>
        ) : (
          <div
            className={`relative overflow-x-auto transition-opacity ${list.isPlaceholderData ? "opacity-60" : ""}`}
          >
            <table className="w-full min-w-[60rem] text-left">
              <caption id="permit-table-caption" className="sr-only">
                Permits, newest first. {total > 0 ? `Showing ${firstShown} to ${lastShown} of ${total}.` : ""}
              </caption>
              <thead className="border-b border-neutral-100 bg-neutral-50 text-xs text-neutral-500">
                <tr>
                  <th scope="col" className="w-12 py-2 pr-1 pl-4">
                    {canSelect && (
                      <HeaderCheckbox
                        state={pageState}
                        disabled={selectableOnPage.length === 0}
                        onChange={(selected) =>
                          dispatch({ type: "set", permits: selectableOnPage, selected })
                        }
                      />
                    )}
                  </th>
                  <th scope="col" className="px-3 py-2.5 font-semibold">
                    Issued
                  </th>
                  <th scope="col" className="px-3 py-2.5 font-semibold">
                    Plate
                  </th>
                  <th scope="col" className="px-3 py-2.5 font-semibold">
                    Permit
                  </th>
                  <th scope="col" className="px-3 py-2.5 font-semibold">
                    Reference code
                  </th>
                  <th scope="col" className="px-3 py-2.5 font-semibold">
                    Department
                  </th>
                  <th scope="col" className="px-3 py-2.5 text-right font-semibold">
                    Amount
                  </th>
                  <th scope="col" className="py-2.5 pr-4 pl-3 font-semibold">
                    Billing
                  </th>
                </tr>
              </thead>
              <tbody>
                {list.isPending && <SkeletonRows />}
                {list.data && rows.length === 0 && (
                  <tr>
                    <td colSpan={8} className="px-5 py-12">
                      <p className="font-bold">No permits match these filters.</p>
                      <p className="mt-1 text-neutral-500">
                        Try another period or department, or show permits that are already invoiced.
                      </p>
                    </td>
                  </tr>
                )}
                {rows.map((row) => (
                  <PermitTableRow
                    key={row.id}
                    row={row}
                    org={org}
                    canSelect={canSelect}
                    selected={selection.has(row.id)}
                    onToggle={() => dispatch({ type: "toggle", permit: row })}
                  />
                ))}
              </tbody>
            </table>
          </div>
        )}

        {total > PAGE_SIZE && (
          <nav
            aria-label="Pages"
            className="flex items-center justify-between gap-3 border-t border-neutral-100 px-4 py-3"
          >
            <p className="text-neutral-500">
              {firstShown}–{lastShown} of {total.toLocaleString("en-CA")}
            </p>
            <div className="flex gap-2">
              <PageButton disabled={params.page <= 1} onClick={() => update({ page: params.page - 1 })}>
                Previous
              </PageButton>
              <PageButton
                disabled={params.page >= pageCount}
                onClick={() => update({ page: params.page + 1 })}
              >
                Next
              </PageButton>
            </div>
          </nav>
        )}
      </section>

      {selection.size > 0 && (
        <div
          role="region"
          aria-label="Selected permits"
          className="fixed inset-x-0 bottom-0 z-20 border-t border-neutral-100 bg-white/95 backdrop-blur lg:left-60"
        >
          <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3 sm:px-6 lg:px-8">
            <p className="mr-auto">
              <span className="font-bold">{plural(selection.size, "permit")} selected</span>
              <span className="font-mono text-neutral-700">
                {" "}
                · {formatCents(selectionTotal(selection), org.currency)}
              </span>
            </p>
            <button
              type="button"
              onClick={() => dispatch({ type: "clear" })}
              className="min-h-10 rounded-md px-3 font-semibold text-neutral-700 hover:bg-neutral-50"
            >
              Clear selection
            </button>
            {selectionActions?.({
              organisation: org,
              selection,
              clearSelection: () => dispatch({ type: "clear" }),
            })}
          </div>
        </div>
      )}
    </div>
  );
}

function isSelectable(row: PermitRow): boolean {
  return row.status !== "voided" && row.invoiceId === null;
}

function PermitTableRow({
  row,
  org,
  canSelect,
  selected,
  onToggle,
}: {
  row: PermitRow;
  org: Organisation;
  canSelect: boolean;
  selected: boolean;
  onToggle: () => void;
}) {
  const selectable = isSelectable(row);
  const multiDay = calendarDayIn(row.startsAt, org.timezone) !== calendarDayIn(row.endsAt, org.timezone);
  return (
    <tr
      className={`border-b border-neutral-100 last:border-b-0 ${selected ? "bg-primary-100" : "hover:bg-neutral-50"}`}
    >
      <td className="py-2 pr-1 pl-4 align-top">
        {canSelect && selectable && (
          <input
            type="checkbox"
            checked={selected}
            onChange={onToggle}
            aria-label={`Select permit ${row.confirmationNumber}, plate ${row.plate}`}
            className="mt-1 size-4 accent-primary-600"
          />
        )}
      </td>
      <td className="px-3 py-2 align-top whitespace-nowrap">
        <span className="block font-semibold">{formatDay(row.startsAt, org.timezone)}</span>
        <span className="block text-xs text-neutral-500">
          {multiDay ? `to ${formatDay(row.endsAt, org.timezone)}` : formatTime(row.startsAt, org.timezone)}
        </span>
      </td>
      <td className="px-3 py-2 align-top whitespace-nowrap">
        <span className="block font-mono font-medium">{row.plate}</span>
        <span className="block text-xs text-neutral-500">{row.region}</span>
      </td>
      <td className="px-3 py-2 align-top">
        <span className="block">{row.eventName ?? permitTypeLabel[row.permitType]}</span>
        <span className="block text-xs text-neutral-500">
          <span className="font-mono">{row.confirmationNumber}</span> · {row.location}
        </span>
      </td>
      <td className="px-3 py-2 align-top whitespace-nowrap">
        <span className="block font-mono">{row.referenceCode}</span>
        <span className="block font-mono text-xs text-neutral-500">{row.ledgerCode}</span>
      </td>
      <td className="px-3 py-2 align-top">{row.departmentName}</td>
      <td className="px-3 py-2 text-right align-top font-mono whitespace-nowrap">
        {formatCents(row.amountCents, org.currency)}
      </td>
      <td className="py-2 pr-4 pl-3 align-top whitespace-nowrap">
        {row.status === "voided" ? (
          <span className="text-neutral-500">Voided</span>
        ) : row.invoiceNumber ? (
          <span className="font-mono">{row.invoiceNumber}</span>
        ) : (
          <span className="text-neutral-700">Not billed</span>
        )}
      </td>
    </tr>
  );
}

function HeaderCheckbox({
  state,
  disabled,
  onChange,
}: {
  state: "all" | "some" | "none";
  disabled: boolean;
  onChange: (selected: boolean) => void;
}) {
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (ref.current) ref.current.indeterminate = state === "some";
  }, [state]);
  return (
    <input
      ref={ref}
      type="checkbox"
      checked={state === "all"}
      disabled={disabled}
      onChange={() => onChange(state !== "all")}
      aria-label="Select every billable permit on this page"
      className="size-4 accent-primary-600"
    />
  );
}

function Select({
  label,
  value,
  onChange,
  children,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  children: ReactNode;
}) {
  const id = useId();
  return (
    <div className="min-w-0">
      <label htmlFor={id} className="block text-xs font-semibold text-neutral-700">
        {label}
      </label>
      <select
        id={id}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="mt-1 block min-h-10 w-full rounded-md border border-neutral-300 bg-white px-2.5 text-neutral-900"
      >
        {children}
      </select>
    </div>
  );
}

function DateField({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
}) {
  const id = useId();
  return (
    <div className="min-w-0">
      <label htmlFor={id} className="block text-xs font-semibold text-neutral-700">
        {label}
      </label>
      <input
        id={id}
        type="date"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="mt-1 block min-h-10 w-full rounded-md border border-neutral-300 bg-white px-2.5 font-mono text-neutral-900"
      />
    </div>
  );
}

function SearchBox({ value, onSearch }: { value: string; onSearch: (value: string) => void }) {
  const id = useId();
  const [text, setText] = useState(value);
  const latest = useRef(onSearch);
  latest.current = onSearch;

  useEffect(() => {
    if (text.trim() === value) return;
    const timer = setTimeout(() => latest.current(text.trim()), 300);
    return () => clearTimeout(timer);
  }, [text, value]);

  return (
    <div className="min-w-0">
      <label htmlFor={id} className="block text-xs font-semibold text-neutral-700">
        Plate or confirmation number
      </label>
      <input
        id={id}
        type="search"
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder="e.g. 640 CBK"
        autoComplete="off"
        spellCheck={false}
        className="mt-1 block min-h-10 w-full rounded-md border border-neutral-300 bg-white px-2.5 font-mono text-neutral-900 placeholder:font-sans placeholder:text-neutral-500"
      />
    </div>
  );
}

function BillingTabs({
  value,
  onChange,
}: {
  value: PermitBillingFilter;
  onChange: (value: PermitBillingFilter) => void;
}) {
  return (
    <fieldset className="min-w-0">
      <legend className="sr-only">Show</legend>
      <div className="inline-flex rounded-md border border-neutral-300 p-0.5">
        {(Object.keys(billingLabels) as PermitBillingFilter[]).map((key) => (
          <label
            key={key}
            className={`flex min-h-9 cursor-pointer items-center rounded px-3 font-semibold has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-accent-500 ${
              value === key ? "bg-primary-700 text-white" : "text-neutral-700 hover:bg-neutral-50"
            }`}
          >
            <input
              type="radio"
              name="billing"
              value={key}
              checked={value === key}
              onChange={() => onChange(key)}
              className="sr-only"
            />
            {billingLabels[key]}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

function PageButton({
  disabled,
  onClick,
  children,
}: {
  disabled: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className="min-h-10 rounded-md border border-neutral-300 px-4 font-semibold hover:bg-neutral-50 disabled:cursor-not-allowed disabled:opacity-50"
    >
      {children}
    </button>
  );
}

function SkeletonRows() {
  return (
    <>
      {Array.from({ length: 8 }, (_, i) => (
        <tr key={i} className="border-b border-neutral-100" aria-hidden="true">
          <td colSpan={8} className="px-4 py-3">
            <span
              className="block h-4 rounded bg-neutral-100"
              style={{ width: `${60 + ((i * 37) % 35)}%` }}
            />
          </td>
        </tr>
      ))}
    </>
  );
}

function ListSkeleton() {
  return (
    <div className="rounded-lg border border-neutral-100 bg-white p-6" aria-busy="true">
      <span className="sr-only">Loading</span>
      <span className="block h-4 w-1/3 rounded bg-neutral-100" />
      <span className="mt-3 block h-4 w-1/2 rounded bg-neutral-100" />
    </div>
  );
}
