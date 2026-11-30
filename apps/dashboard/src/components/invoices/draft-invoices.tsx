"use client";

import { formatCents, type InvoiceGrouping } from "@offstreet/domain";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useState } from "react";
import type { SelectionActionsProps } from "@/components/permits/permit-list";
import { buttonStyles, Modal } from "@/components/ui/modal";
import { formatCalendarDay, plural } from "@/lib/format";
import { useTRPC } from "@/trpc/client";

const groupingOptions: { value: InvoiceGrouping; label: string; hint: string }[] = [
  {
    value: "department",
    label: "One invoice per department",
    hint: "Each department gets a single invoice, even if it books to several ledger codes.",
  },
  {
    value: "ledger_code",
    label: "One invoice per ledger code",
    hint: "For finance offices that journal each account separately.",
  },
];

/** The "Draft invoices" button on the permit selection bar, and its review dialog. */
export function DraftInvoicesAction({ organisation, selection, clearSelection }: SelectionActionsProps) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className={buttonStyles.primary}>
        Draft invoices
      </button>
      {open && (
        <DraftDialog
          organisationId={organisation.id}
          currency={organisation.currency}
          permitIds={[...selection.keys()]}
          onClose={() => setOpen(false)}
          onDrafted={clearSelection}
        />
      )}
    </>
  );
}

function DraftDialog({
  organisationId,
  currency,
  permitIds,
  onClose,
  onDrafted,
}: {
  organisationId: string;
  currency: string;
  permitIds: number[];
  onClose: () => void;
  onDrafted: () => void;
}) {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const router = useRouter();
  const [groupBy, setGroupBy] = useState<InvoiceGrouping>("department");

  const preview = useQuery(trpc.invoices.previewDrafts.queryOptions({ organisationId, permitIds, groupBy }));
  const draft = useMutation(
    trpc.invoices.draftFromPermits.mutationOptions({
      onSuccess: async ({ invoiceIds }) => {
        await Promise.all([
          queryClient.invalidateQueries({ queryKey: trpc.permits.pathKey() }),
          queryClient.invalidateQueries({ queryKey: trpc.invoices.pathKey() }),
        ]);
        onDrafted();
        router.push(
          invoiceIds.length === 1 ? `/invoices/${invoiceIds[0]}` : `/invoices?drafted=${invoiceIds.length}`,
        );
      },
      onError: () => {
        // Someone else may have billed some of these permits; show the fresh picture.
        void queryClient.invalidateQueries({ queryKey: trpc.invoices.previewDrafts.pathKey() });
        void queryClient.invalidateQueries({ queryKey: trpc.permits.pathKey() });
      },
    }),
  );

  const invoices = preview.data?.invoices ?? [];
  const unavailable = preview.data?.unavailable ?? [];
  const grandTotal = invoices.reduce((sum, i) => sum + i.totalCents, 0);
  const skipped = new Set(unavailable.map((u) => u.permitId));
  const draftable = permitIds.filter((id) => !skipped.has(id));

  return (
    <Modal
      wide
      title="Draft invoices"
      description={`From ${plural(permitIds.length, "selected permit")}. Drafts can be reviewed and changed before anything is sent.`}
      onClose={onClose}
      footer={
        <>
          <button type="button" onClick={onClose} className={buttonStyles.secondary}>
            Cancel
          </button>
          <button
            type="button"
            disabled={invoices.length === 0 || draft.isPending || preview.isFetching}
            onClick={() => draft.mutate({ organisationId, permitIds: draftable, groupBy })}
            className={buttonStyles.primary}
          >
            {draft.isPending
              ? "Creating drafts..."
              : invoices.length
                ? `Create ${plural(invoices.length, "draft invoice")}`
                : "Nothing to draft"}
          </button>
        </>
      }
    >
      <fieldset>
        <legend className="font-bold">Group permits into</legend>
        <div className="mt-2 grid gap-2 sm:grid-cols-2">
          {groupingOptions.map((option) => (
            <label
              key={option.value}
              className={`flex cursor-pointer gap-3 rounded-md border p-3 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-accent-500 ${
                groupBy === option.value ? "border-primary-600 bg-primary-100" : "border-neutral-300"
              }`}
            >
              <input
                type="radio"
                name="group-by"
                value={option.value}
                checked={groupBy === option.value}
                onChange={() => setGroupBy(option.value)}
                className="mt-1 size-4 accent-primary-600"
              />
              <span>
                <span className="block font-semibold">{option.label}</span>
                <span className="mt-0.5 block text-xs text-neutral-500">{option.hint}</span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>

      {draft.error && (
        <p role="alert" className="mt-4 rounded-md border border-red-700 px-3 py-2 text-red-700">
          {draft.error.message}
        </p>
      )}

      {unavailable.length > 0 && (
        <p role="status" className="mt-4 rounded-md bg-neutral-50 px-3 py-2 text-neutral-700">
          {plural(unavailable.length, "permit")} will be left out because{" "}
          {[...new Set(unavailable.map((u) => u.reason))].join(" or ")}.
        </p>
      )}

      <div className="relative mt-4 overflow-x-auto">
        <table className="w-full text-left">
          <caption className="sr-only">Invoices that will be created</caption>
          <thead className="border-b border-neutral-100 text-xs text-neutral-500">
            <tr>
              <th scope="col" className="py-2 pr-3 font-semibold">
                Bill to
              </th>
              <th scope="col" className="hidden px-3 py-2 font-semibold sm:table-cell">
                Ledger code
              </th>
              <th scope="col" className="px-3 py-2 text-right font-semibold">
                Permits
              </th>
              <th scope="col" className="hidden px-3 py-2 text-right font-semibold sm:table-cell">
                GST
              </th>
              <th scope="col" className="py-2 pl-3 text-right font-semibold">
                Total
              </th>
            </tr>
          </thead>
          <tbody>
            {preview.isPending && (
              <tr>
                <td colSpan={5} className="py-6 text-neutral-500">
                  Working out the invoices...
                </td>
              </tr>
            )}
            {invoices.map((invoice) => (
              <tr
                key={`${invoice.departmentId}-${invoice.ledgerCodeId ?? "all"}`}
                className="border-b border-neutral-100"
              >
                <td className="py-2.5 pr-3 align-top">
                  <span className="block font-semibold">{invoice.departmentName}</span>
                  <span className="block text-xs text-neutral-500">
                    {invoice.departmentKind === "external" ? "External organiser · " : ""}
                    {formatCalendarDay(invoice.periodStart)} to {formatCalendarDay(invoice.periodEnd)}
                  </span>
                </td>
                <td className="hidden px-3 py-2.5 align-top font-mono sm:table-cell">
                  {invoice.ledgerCode ?? "Several"}
                </td>
                <td className="px-3 py-2.5 text-right align-top font-mono">{invoice.lineCount}</td>
                <td className="hidden px-3 py-2.5 text-right align-top font-mono sm:table-cell">
                  {invoice.taxCents ? formatCents(invoice.taxCents, currency) : "None"}
                </td>
                <td className="py-2.5 pl-3 text-right align-top font-mono font-medium">
                  {formatCents(invoice.totalCents, currency)}
                </td>
              </tr>
            ))}
          </tbody>
          {invoices.length > 1 && (
            <tfoot>
              <tr>
                <th scope="row" className="py-2.5 pr-3 font-semibold">
                  All drafts
                </th>
                <td className="hidden sm:table-cell" />
                <td />
                <td className="hidden sm:table-cell" />
                <td className="py-2.5 pl-3 text-right font-mono font-bold">
                  {formatCents(grandTotal, currency)}
                </td>
              </tr>
            </tfoot>
          )}
        </table>
      </div>
    </Modal>
  );
}
