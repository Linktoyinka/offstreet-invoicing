"use client";

import { calendarDayIn, formatCents, invoiceLabel, type InvoiceDetail as Detail } from "@offstreet/domain";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { useOrganisation } from "@/components/shell/organisation";
import { buttonStyles, Modal } from "@/components/ui/modal";
import { formatCalendarDay, formatDay, formatTime, plural } from "@/lib/format";
import { useTRPC } from "@/trpc/client";
import { LifecycleActions } from "./lifecycle-actions";
import { PayLink } from "./pay-link";
import { InvoiceStatusText } from "./status";

const activityLabels: Record<Detail["activity"][number]["kind"], string> = {
  drafted: "Drafted",
  line_removed: "Line removed",
  sent: "Sent",
  paid: "Marked paid",
  voided: "Voided",
};

export function InvoiceDetailView({ invoiceId }: { invoiceId: number }) {
  const { current: org } = useOrganisation();
  const trpc = useTRPC();
  const detail = useQuery(
    trpc.invoices.byId.queryOptions({ organisationId: org?.id ?? "", invoiceId }, { enabled: Boolean(org) }),
  );

  if (!org || detail.isPending) {
    return (
      <div aria-busy="true" className="rounded-lg border border-neutral-100 bg-white p-6">
        <span className="sr-only">Loading invoice</span>
        <span className="block h-6 w-48 rounded bg-neutral-100" />
        <span className="mt-4 block h-4 w-2/3 rounded bg-neutral-100" />
      </div>
    );
  }
  if (detail.isError) {
    return (
      <p role="alert" className="rounded-lg border border-neutral-100 bg-white px-5 py-8">
        This invoice could not be loaded. <BackLink />
      </p>
    );
  }
  if (!detail.data) {
    return (
      <div className="rounded-lg border border-neutral-100 bg-white px-5 py-8">
        <h1 className="text-lg font-extrabold">Invoice not found</h1>
        <p className="mt-1 text-neutral-700">
          It may have been discarded, or it belongs to another organisation. <BackLink />
        </p>
      </div>
    );
  }
  return <InvoiceBody data={detail.data} />;
}

function BackLink() {
  return (
    <Link href="/invoices" className="font-semibold text-accent-600 underline underline-offset-2">
      Back to invoices
    </Link>
  );
}

function InvoiceBody({ data }: { data: Detail }) {
  const { invoice, organisation: org, department, lines } = data;
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const router = useRouter();
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const isDraft = invoice.status === "draft";
  const money = (cents: number) => formatCents(cents, org.currency);

  const refresh = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: trpc.invoices.pathKey() }),
      queryClient.invalidateQueries({ queryKey: trpc.permits.pathKey() }),
    ]);

  const removeLine = useMutation(
    trpc.invoices.removeDraftLine.mutationOptions({
      onSuccess: async ({ remainingLines }) => {
        if (remainingLines === 0) router.push("/invoices");
        await refresh();
      },
    }),
  );
  const discard = useMutation(
    trpc.invoices.discardDraft.mutationOptions({
      onSuccess: async () => {
        router.push("/invoices");
        await refresh();
      },
    }),
  );

  return (
    <div>
      <p className="mb-2">
        <Link href="/invoices" className="font-semibold text-accent-600 underline-offset-2 hover:underline">
          Invoices
        </Link>
      </p>
      <div className="flex flex-wrap items-start justify-between gap-4 pb-5">
        <div>
          <h1 className="font-mono text-2xl font-medium tracking-tight">{invoiceLabel(invoice)}</h1>
          <p className="mt-1 text-neutral-700">
            <InvoiceStatusText status={invoice.status} overdue={isOverdue(data)} />
            <span className="text-neutral-500">
              {" · "}
              {statusDetail(data)}
            </span>
          </p>
        </div>
        <LifecycleActions
          detail={data}
          extra={
            isDraft ? (
              <button type="button" onClick={() => setConfirmDiscard(true)} className={buttonStyles.danger}>
                Discard draft
              </button>
            ) : null
          }
        />
      </div>

      {(removeLine.error || discard.error) && (
        <p role="alert" className="mb-4 rounded-md border border-red-700 px-3 py-2 text-red-700">
          {(removeLine.error ?? discard.error)!.message}
        </p>
      )}

      <PayLink detail={data} />

      <section aria-label="Invoice" className="rounded-lg border border-neutral-100 bg-white">
        <div className="grid gap-6 border-b border-neutral-100 p-5 sm:grid-cols-3">
          <Block title="Bill to">
            <span className="block font-bold">{department.name}</span>
            <span className="block">Attn: {department.contactName}</span>
            <span className="block text-neutral-500">{department.contactEmail}</span>
            {department.kind === "external" && (
              <span className="block text-neutral-500">External organiser</span>
            )}
          </Block>
          <Block title="From">
            <span className="block font-bold">{org.name}</span>
            <span className="block whitespace-pre-line text-neutral-700">{org.remitTo}</span>
            {org.gstNumber && invoice.taxRateBps > 0 && (
              <span className="block text-neutral-500">GST {org.gstNumber}</span>
            )}
          </Block>
          <Block title="Details">
            <dl className="grid grid-cols-[max-content_1fr] gap-x-4 gap-y-1">
              <dt className="text-neutral-500">Ledger code</dt>
              <dd className="font-mono">{data.ledgerCode ?? "Per line"}</dd>
              <dt className="text-neutral-500">Service</dt>
              <dd>
                {formatCalendarDay(invoice.periodStart)} to {formatCalendarDay(invoice.periodEnd)}
              </dd>
              <dt className="text-neutral-500">Terms</dt>
              <dd>Net {org.paymentTermsDays} days</dd>
              {invoice.dueOn && (
                <>
                  <dt className="text-neutral-500">Due</dt>
                  <dd>{formatCalendarDay(invoice.dueOn)}</dd>
                </>
              )}
            </dl>
          </Block>
        </div>

        <div
          tabIndex={0}
          role="region"
          aria-label="Invoice lines, scrolls sideways"
          className="relative overflow-x-auto"
        >
          <table className="w-full min-w-[44rem] text-left">
            <caption className="sr-only">{plural(lines.length, "line")}</caption>
            <thead className="border-b border-neutral-100 bg-neutral-50 text-xs text-neutral-500">
              <tr>
                <th scope="col" className="py-2.5 pr-3 pl-5 font-semibold">
                  Date
                </th>
                <th scope="col" className="px-3 py-2.5 font-semibold">
                  Description
                </th>
                <th scope="col" className="px-3 py-2.5 font-semibold">
                  Ledger code
                </th>
                <th scope="col" className="px-3 py-2.5 text-right font-semibold">
                  Amount
                </th>
                {isDraft && (
                  <th scope="col" className="py-2.5 pr-5 pl-3">
                    <span className="sr-only">Remove</span>
                  </th>
                )}
              </tr>
            </thead>
            <tbody>
              {lines.map((line) => (
                <tr key={line.id} className="border-b border-neutral-100">
                  <td className="py-2 pr-3 pl-5 align-middle whitespace-nowrap">
                    {formatCalendarDay(line.serviceDate)}
                  </td>
                  <td className="px-3 py-2 align-middle">{line.description}</td>
                  <td className="px-3 py-2 align-middle font-mono whitespace-nowrap">{line.ledgerCode}</td>
                  <td className="px-3 py-2 text-right align-middle font-mono whitespace-nowrap">
                    {money(line.amountCents)}
                  </td>
                  {isDraft && (
                    <td className="py-0.5 pr-5 pl-3 text-right align-middle">
                      <button
                        type="button"
                        disabled={removeLine.isPending}
                        onClick={() =>
                          removeLine.mutate({
                            organisationId: org.id,
                            invoiceId: invoice.id,
                            lineId: line.id,
                          })
                        }
                        aria-label={`Remove ${line.plate}, ${formatCalendarDay(line.serviceDate)}, from this draft`}
                        className={buttonStyles.quiet}
                      >
                        Remove
                      </button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <dl className="ml-auto grid max-w-xs grid-cols-[1fr_auto] gap-x-6 gap-y-1 p-5 text-right">
          <dt className="text-neutral-500">Subtotal</dt>
          <dd className="font-mono">{money(invoice.subtotalCents)}</dd>
          <dt className="text-neutral-500">
            {invoice.taxRateBps > 0 ? `GST (${invoice.taxRateBps / 100}%)` : "GST (internal, not charged)"}
          </dt>
          <dd className="font-mono">{money(invoice.taxCents)}</dd>
          <dt className="border-t border-neutral-100 pt-2 font-bold">Total</dt>
          <dd className="border-t border-neutral-100 pt-2 font-mono text-lg font-medium">
            {money(invoice.totalCents)}
          </dd>
        </dl>
      </section>

      <section aria-labelledby="activity-heading" className="mt-6">
        <h2 id="activity-heading" className="font-bold">
          Activity
        </h2>
        <ol className="mt-2 space-y-2">
          {data.activity.map((entry, i) => (
            <li key={i} className="text-neutral-700">
              <span className="font-semibold text-neutral-900">{activityLabels[entry.kind]}</span> by{" "}
              {entry.actor}, {formatDay(entry.occurredAt, org.timezone)} at{" "}
              {formatTime(entry.occurredAt, org.timezone)}
              {entry.detail && <span className="block text-neutral-500">{entry.detail}</span>}
            </li>
          ))}
        </ol>
      </section>

      {data.emails.length > 0 && (
        <section aria-labelledby="email-heading" className="mt-6">
          <h2 id="email-heading" className="font-bold">
            Email
          </h2>
          <p className="text-xs text-neutral-500">
            Delivery is simulated in this concept; this is what was sent.
          </p>
          {data.emails.map((email, i) => (
            <details key={i} className="mt-2 rounded-md border border-neutral-100 bg-white">
              <summary className="cursor-pointer px-4 py-3">
                <span className="font-semibold">{email.subject}</span>
                <span className="block text-neutral-500">
                  To {email.to}, {formatDay(email.createdAt, org.timezone)} at{" "}
                  {formatTime(email.createdAt, org.timezone)}
                </span>
              </summary>
              <pre className="border-t border-neutral-100 px-4 py-3 font-sans text-sm whitespace-pre-wrap text-neutral-700">
                {email.body}
              </pre>
            </details>
          ))}
        </section>
      )}

      {confirmDiscard && (
        <Modal
          title={`Discard ${invoiceLabel(invoice)}?`}
          description={`Its ${plural(lines.length, "permit")} go back to the permit list, ready to bill again. Nothing has been sent, so no number is lost.`}
          onClose={() => setConfirmDiscard(false)}
          footer={
            <>
              <button
                type="button"
                onClick={() => setConfirmDiscard(false)}
                className={buttonStyles.secondary}
              >
                Keep draft
              </button>
              <button
                type="button"
                disabled={discard.isPending}
                onClick={() => discard.mutate({ organisationId: org.id, invoiceId: invoice.id })}
                className={buttonStyles.danger}
              >
                {discard.isPending ? "Discarding..." : "Discard draft"}
              </button>
            </>
          }
        >
          <p>
            {department.name}, {money(invoice.totalCents)}.
          </p>
        </Modal>
      )}
    </div>
  );
}

function Block({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <h2 className="mb-1.5 text-xs font-semibold text-neutral-500">{title}</h2>
      {children}
    </div>
  );
}

function isOverdue({ invoice, organisation }: Detail): boolean {
  return (
    invoice.status === "sent" &&
    invoice.dueOn !== null &&
    invoice.dueOn < calendarDayIn(new Date(), organisation.timezone)
  );
}

function statusDetail({ invoice, organisation }: Detail): string {
  switch (invoice.status) {
    case "draft":
      return "Gets its number when sent";
    case "sent":
      return `Issued ${formatCalendarDay(invoice.issuedOn!)}, due ${formatCalendarDay(invoice.dueOn!)}`;
    case "paid":
      return `Paid ${formatCalendarDay(calendarDayIn(invoice.paidAt!, organisation.timezone))}, ref. ${invoice.paymentReference}`;
    case "void":
      return `Voided: ${invoice.voidReason}`;
  }
}
