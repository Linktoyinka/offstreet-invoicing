"use client";

import {
  calendarDayIn,
  formatCents,
  invoiceEmail,
  invoiceLabel,
  issueDates,
  type InvoiceDetail,
} from "@offstreet/domain";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useId, useState, type ReactNode } from "react";
import { buttonStyles, Modal } from "@/components/ui/modal";
import { plural } from "@/lib/format";
import { useTRPC } from "@/trpc/client";

type Dialog = "send" | "pay" | "void" | null;

/** Send, mark paid, void and PDF download for one invoice, by status. */
export function LifecycleActions({ detail, extra }: { detail: InvoiceDetail; extra?: ReactNode }) {
  const [dialog, setDialog] = useState<Dialog>(null);
  const { invoice, organisation: org } = detail;
  const pdfUrl = `/api/invoices/${invoice.id}/pdf?organisation=${encodeURIComponent(org.id)}`;

  return (
    <div className="flex flex-wrap gap-2">
      <a href={pdfUrl} target="_blank" rel="noopener" className={buttonStyles.secondary}>
        {invoice.status === "draft" ? "Preview PDF" : "PDF"}
      </a>
      {extra}
      {invoice.status === "sent" && (
        <>
          <button type="button" onClick={() => setDialog("void")} className={buttonStyles.danger}>
            Void
          </button>
          <button type="button" onClick={() => setDialog("pay")} className={buttonStyles.primary}>
            Mark paid
          </button>
        </>
      )}
      {invoice.status === "draft" && (
        <button type="button" onClick={() => setDialog("send")} className={buttonStyles.primary}>
          Send invoice
        </button>
      )}

      {dialog === "send" && <SendDialog detail={detail} onClose={() => setDialog(null)} />}
      {dialog === "pay" && <PayDialog detail={detail} onClose={() => setDialog(null)} />}
      {dialog === "void" && <VoidDialog detail={detail} onClose={() => setDialog(null)} />}
    </div>
  );
}

function useRefresh() {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  return () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: trpc.invoices.pathKey() }),
      queryClient.invalidateQueries({ queryKey: trpc.permits.pathKey() }),
    ]);
}

function Field({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: (id: string, hintId: string | undefined) => ReactNode;
}) {
  const id = useId();
  const hintId = hint ? `${id}-hint` : undefined;
  return (
    <div className="mt-4 first:mt-0">
      <label htmlFor={id} className="block font-semibold">
        {label}
      </label>
      {hint && (
        <p id={hintId} className="text-xs text-neutral-500">
          {hint}
        </p>
      )}
      <div className="mt-1">{children(id, hintId)}</div>
    </div>
  );
}

const inputClass =
  "block min-h-10 w-full rounded-md border border-neutral-300 bg-white px-2.5 text-neutral-900 aria-[invalid=true]:border-red-700";

function ErrorText({ error }: { error: { message: string } | null }) {
  if (!error) return null;
  return (
    <p role="alert" className="mt-4 rounded-md border border-red-700 px-3 py-2 text-red-700">
      {error.message}
    </p>
  );
}

function SendDialog({ detail, onClose }: { detail: InvoiceDetail; onClose: () => void }) {
  const trpc = useTRPC();
  const refresh = useRefresh();
  const { invoice, organisation: org, department } = detail;
  const [to, setTo] = useState(department.contactEmail);
  const send = useMutation(
    trpc.invoices.send.mutationOptions({
      onSuccess: async () => {
        await refresh();
        onClose();
      },
    }),
  );
  // What the email will say; the real number is allocated on send.
  const { dueOn, year } = issueDates(new Date(), org.timezone, org.paymentTermsDays);
  const preview = invoiceEmail(detail, `${org.invoicePrefix}-${year}-####`, dueOn);

  return (
    <Modal
      wide
      title={`Send ${invoiceLabel(invoice)}`}
      description={`${department.name}, ${formatCents(invoice.totalCents, org.currency)}. Sending allocates the next ${org.invoicePrefix} number, dates the invoice today and starts net ${org.paymentTermsDays} terms.`}
      onClose={onClose}
      footer={
        <>
          <button type="button" onClick={onClose} className={buttonStyles.secondary}>
            Cancel
          </button>
          <button
            type="submit"
            form="send-invoice"
            disabled={send.isPending}
            className={buttonStyles.primary}
          >
            {send.isPending ? "Sending..." : "Send invoice"}
          </button>
        </>
      }
    >
      <form
        id="send-invoice"
        onSubmit={(event) => {
          event.preventDefault();
          send.mutate({ organisationId: org.id, invoiceId: invoice.id, to });
        }}
      >
        <Field label="Send to" hint={`Billing contact on file: ${department.contactName}`}>
          {(id, hintId) => (
            <input
              id={id}
              type="email"
              required
              value={to}
              onChange={(e) => setTo(e.target.value)}
              aria-describedby={hintId}
              autoComplete="off"
              className={inputClass}
            />
          )}
        </Field>
      </form>
      <div className="mt-5">
        <p className="font-semibold">Email</p>
        <p className="text-xs text-neutral-500">
          Delivery is simulated in this concept: the email is stored with the invoice instead of being sent.
        </p>
        <div className="mt-2 rounded-md border border-neutral-100 bg-neutral-50 p-3">
          <p className="font-semibold">{preview.subject}</p>
          <pre className="mt-2 font-sans text-sm whitespace-pre-wrap text-neutral-700">{preview.body}</pre>
        </div>
      </div>
      <ErrorText error={send.error} />
    </Modal>
  );
}

function PayDialog({ detail, onClose }: { detail: InvoiceDetail; onClose: () => void }) {
  const trpc = useTRPC();
  const refresh = useRefresh();
  const { invoice, organisation: org, department } = detail;
  const today = calendarDayIn(new Date(), org.timezone);
  const [paidOn, setPaidOn] = useState(today);
  const [reference, setReference] = useState("");
  const pay = useMutation(
    trpc.invoices.markPaid.mutationOptions({
      onSuccess: async () => {
        await refresh();
        onClose();
      },
    }),
  );
  const internal = department.kind === "internal";

  return (
    <Modal
      title={`Mark ${invoiceLabel(invoice)} paid`}
      description={`${formatCents(invoice.totalCents, org.currency)} from ${department.name}.`}
      onClose={onClose}
      footer={
        <>
          <button type="button" onClick={onClose} className={buttonStyles.secondary}>
            Cancel
          </button>
          <button type="submit" form="mark-paid" disabled={pay.isPending} className={buttonStyles.primary}>
            {pay.isPending ? "Saving..." : "Mark paid"}
          </button>
        </>
      }
    >
      <form
        id="mark-paid"
        onSubmit={(event) => {
          event.preventDefault();
          pay.mutate({ organisationId: org.id, invoiceId: invoice.id, paidOn, reference });
        }}
      >
        <Field label="Paid on">
          {(id) => (
            <input
              id={id}
              type="date"
              required
              value={paidOn}
              min={invoice.issuedOn ?? undefined}
              max={today}
              onChange={(e) => setPaidOn(e.target.value)}
              className={`${inputClass} font-mono`}
            />
          )}
        </Field>
        <Field
          label={internal ? "Journal entry number" : "Payment reference"}
          hint={
            internal ? "From the finance system, e.g. JE-2026-04418" : "Cheque, EFT or card payment reference"
          }
        >
          {(id, hintId) => (
            <input
              id={id}
              required
              maxLength={80}
              value={reference}
              onChange={(e) => setReference(e.target.value)}
              aria-describedby={hintId}
              autoComplete="off"
              className={`${inputClass} font-mono`}
            />
          )}
        </Field>
      </form>
      <ErrorText error={pay.error} />
    </Modal>
  );
}

function VoidDialog({ detail, onClose }: { detail: InvoiceDetail; onClose: () => void }) {
  const trpc = useTRPC();
  const refresh = useRefresh();
  const { invoice, organisation: org, lines } = detail;
  const [reason, setReason] = useState("");
  const voidInvoice = useMutation(
    trpc.invoices.void.mutationOptions({
      onSuccess: async () => {
        await refresh();
        onClose();
      },
    }),
  );

  return (
    <Modal
      title={`Void ${invoiceLabel(invoice)}?`}
      description={`The number stays on record so the sequence has no gaps. Its ${plural(lines.length, "permit")} go back to the permit list to be billed again.`}
      onClose={onClose}
      footer={
        <>
          <button type="button" onClick={onClose} className={buttonStyles.secondary}>
            Keep invoice
          </button>
          <button
            type="submit"
            form="void-invoice"
            disabled={voidInvoice.isPending}
            className={buttonStyles.danger}
          >
            {voidInvoice.isPending ? "Voiding..." : "Void invoice"}
          </button>
        </>
      }
    >
      <form
        id="void-invoice"
        onSubmit={(event) => {
          event.preventDefault();
          voidInvoice.mutate({ organisationId: org.id, invoiceId: invoice.id, reason });
        }}
      >
        <Field label="Reason" hint="Shown in the activity log, e.g. billed to the wrong department">
          {(id, hintId) => (
            <textarea
              id={id}
              required
              maxLength={200}
              rows={3}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              aria-describedby={hintId}
              className={`${inputClass} py-2`}
            />
          )}
        </Field>
      </form>
      <ErrorText error={voidInvoice.error} />
    </Modal>
  );
}
