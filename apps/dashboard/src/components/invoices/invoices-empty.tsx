import { InvoiceIcon } from "@/components/icons";
import { FirstInvoiceNumber } from "@/components/shell/org-text";

const steps = [
  {
    title: "Filter the permit list",
    body: "Narrow by department, reference code and date range, for example Athletics permits issued in October.",
  },
  {
    title: "Select what to bill",
    body: "Tick individual permits or the whole filtered set. Voided and already-invoiced permits are left out.",
  },
  {
    title: "Review the draft",
    body: "One draft per department or ledger code, each permit a line item, ready to send or adjust.",
  },
];

/** Shown until the organisation has its first invoice. */
export function InvoicesEmpty() {
  return (
    <div className="px-5 py-10 sm:px-10 sm:py-14">
      <div className="mx-auto max-w-3xl">
        <InvoiceIcon width={32} height={32} className="text-primary-600" />
        <h2 className="mt-4 text-lg font-extrabold">No invoices yet</h2>
        <p className="mt-2 max-w-2xl text-neutral-700">
          Invoices are generated from the permit list, so nobody has to export to a spreadsheet and fill in a
          PDF by hand. Pick the permits a department owes for and the draft is built for you, with each permit
          as a line item and the department&apos;s ledger code already filled in. The first invoice you send
          will be numbered <FirstInvoiceNumber />.
        </p>

        <ol className="mt-8 grid gap-6 sm:grid-cols-3">
          {steps.map((step, index) => (
            <li key={step.title} className="flex gap-3 sm:block">
              <span className="grid size-7 shrink-0 place-items-center rounded-full border border-primary-600 font-mono text-xs font-medium text-primary-700">
                {index + 1}
              </span>
              <span className="block sm:mt-3">
                <span className="block font-bold">{step.title}</span>
                <span className="mt-1 block text-neutral-500">{step.body}</span>
              </span>
            </li>
          ))}
        </ol>
      </div>
    </div>
  );
}
