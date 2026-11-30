import type { InvoiceStatus } from "@offstreet/domain";

export const statusLabels: Record<InvoiceStatus, string> = {
  draft: "Draft",
  sent: "Sent",
  paid: "Paid",
  void: "Void",
};

const statusStyles: Record<InvoiceStatus, string> = {
  draft: "text-neutral-700",
  sent: "text-accent-600",
  paid: "text-primary-700",
  void: "text-neutral-500 line-through",
};

/** Invoice status as plain weighted text; colour is never the only signal. */
export function InvoiceStatusText({ status, overdue = false }: { status: InvoiceStatus; overdue?: boolean }) {
  if (overdue) return <span className="font-bold text-red-700">Overdue</span>;
  return <span className={`font-bold ${statusStyles[status]}`}>{statusLabels[status]}</span>;
}
