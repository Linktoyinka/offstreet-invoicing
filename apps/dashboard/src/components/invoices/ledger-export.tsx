"use client";

import { calendarDayIn, formatCents, isCalendarDay, monthRange } from "@offstreet/domain";
import { useQuery } from "@tanstack/react-query";
import { useId, useState } from "react";
import { useOrganisation } from "@/components/shell/organisation";
import { buttonStyles, Modal } from "@/components/ui/modal";
import { plural } from "@/lib/format";
import { useTRPC } from "@/trpc/client";

/** "Export to ledger" button and dialog: pick a date range, see what it covers, download the CSV. */
export function LedgerExportButton() {
  const { current: org } = useOrganisation();
  const [open, setOpen] = useState(false);
  if (!org) return null;
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className={buttonStyles.secondary}>
        Export to ledger
      </button>
      {open && (
        <LedgerExportDialog
          organisationId={org.id}
          currency={org.currency}
          today={calendarDayIn(new Date(), org.timezone)}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  );
}

function LedgerExportDialog({
  organisationId,
  currency,
  today,
  onClose,
}: {
  organisationId: string;
  currency: string;
  today: string;
  onClose: () => void;
}) {
  const trpc = useTRPC();
  const lastMonth = monthRange(today, -1);
  const [from, setFrom] = useState(lastMonth.from);
  const [to, setTo] = useState(lastMonth.to);
  const fromId = useId();
  const toId = useId();
  const valid = isCalendarDay(from) && isCalendarDay(to) && from <= to;

  const preview = useQuery({
    ...trpc.exports.ledgerPreview.queryOptions({ organisationId, from, to }, { enabled: valid }),
  });
  const href = `/api/exports/ledger?${new URLSearchParams({ organisation: organisationId, from, to })}`;
  const money = (cents: number) => formatCents(cents, currency);

  return (
    <Modal
      title="Export to ledger"
      description="A CSV for the general ledger: invoices sent or paid with an issue date in the range, one row per invoice and ledger code, with net, GST and total."
      onClose={onClose}
      footer={
        <>
          <button type="button" onClick={onClose} className={buttonStyles.secondary}>
            Close
          </button>
          {valid && preview.data && preview.data.rowCount > 0 ? (
            <a href={href} download={preview.data.filename} className={buttonStyles.primary}>
              Download CSV
            </a>
          ) : (
            <button type="button" disabled className={buttonStyles.primary}>
              Download CSV
            </button>
          )}
        </>
      }
    >
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label htmlFor={fromId} className="block font-semibold">
            Issued from
          </label>
          <input
            id={fromId}
            type="date"
            value={from}
            max={to}
            onChange={(e) => setFrom(e.target.value)}
            className="mt-1 block min-h-10 w-full rounded-md border border-neutral-300 bg-white px-2.5 font-mono"
          />
        </div>
        <div>
          <label htmlFor={toId} className="block font-semibold">
            To
          </label>
          <input
            id={toId}
            type="date"
            value={to}
            min={from}
            onChange={(e) => setTo(e.target.value)}
            className="mt-1 block min-h-10 w-full rounded-md border border-neutral-300 bg-white px-2.5 font-mono"
          />
        </div>
      </div>

      <div className="mt-4 rounded-md bg-neutral-50 p-3" aria-live="polite">
        {!valid ? (
          <p className="text-red-700">Choose a start date on or before the end date.</p>
        ) : preview.isPending ? (
          <p className="text-neutral-500">Counting invoices...</p>
        ) : preview.isError ? (
          <p className="text-red-700">{preview.error.message}</p>
        ) : preview.data.rowCount === 0 ? (
          <p className="text-neutral-700">No invoices were sent or paid in this range.</p>
        ) : (
          <>
            <p>
              <span className="font-semibold">{plural(preview.data.invoiceCount, "invoice")}</span> in{" "}
              {plural(preview.data.rowCount, "ledger row")}
            </p>
            <dl className="mt-2 grid grid-cols-[1fr_auto] gap-y-1 text-sm">
              <dt className="text-neutral-500">Net</dt>
              <dd className="text-right font-mono">{money(preview.data.netCents)}</dd>
              <dt className="text-neutral-500">GST</dt>
              <dd className="text-right font-mono">{money(preview.data.gstCents)}</dd>
              <dt className="font-semibold">Total</dt>
              <dd className="text-right font-mono font-medium">{money(preview.data.totalCents)}</dd>
            </dl>
            <p className="mt-2 font-mono text-xs text-neutral-500">{preview.data.filename}</p>
          </>
        )}
      </div>
    </Modal>
  );
}
