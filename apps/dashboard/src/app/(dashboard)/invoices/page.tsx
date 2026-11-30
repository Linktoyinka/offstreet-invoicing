import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRightIcon, InvoiceIcon } from "@/components/icons";
import { FirstInvoiceNumber, OrgName } from "@/components/shell/org-text";

export const metadata: Metadata = { title: "Invoices" };

const columns = ["Invoice", "Billed to", "Ledger code", "Permits", "Amount", "Due", "Status"];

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

export default function InvoicesPage() {
  return (
    <div className="mx-auto max-w-6xl">
      <div className="flex flex-wrap items-end justify-between gap-4 pb-6">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight">Invoices</h1>
          <p className="mt-1 max-w-2xl text-neutral-500">
            Bill departments and event organisers at <OrgName /> for the permits they issued.
          </p>
        </div>
        <Link
          href="/permits"
          className="inline-flex min-h-10 items-center gap-2 rounded-md bg-primary-600 px-4 font-bold text-white hover:bg-primary-700"
        >
          Open permit list
          <ArrowRightIcon width={16} height={16} />
        </Link>
      </div>

      <section
        aria-labelledby="invoice-table-heading"
        className="overflow-hidden rounded-lg border border-neutral-100 bg-white"
      >
        <h2 id="invoice-table-heading" className="sr-only">
          All invoices
        </h2>
        <div className="hidden overflow-x-auto sm:block">
          <table className="w-full min-w-[44rem] text-left">
            <thead className="border-b border-neutral-100 bg-neutral-50 text-xs text-neutral-500">
              <tr>
                {columns.map((column) => (
                  <th key={column} scope="col" className="px-4 py-2.5 font-semibold">
                    {column}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              <tr>
                <td colSpan={columns.length} className="p-0">
                  <span className="sr-only">No invoices yet.</span>
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        <div className="border-neutral-100 px-5 sm:border-t py-10 sm:px-10 sm:py-14">
          <div className="mx-auto max-w-3xl">
            <InvoiceIcon width={32} height={32} className="text-primary-600" />
            <h3 className="mt-4 text-lg font-extrabold">No invoices yet</h3>
            <p className="mt-2 max-w-2xl text-neutral-700">
              Invoices are generated from the permit list, so nobody has to export to a spreadsheet and fill
              in a PDF by hand. Pick the permits a department owes for and the draft is built for you, with
              each permit as a line item and the department&apos;s ledger code already filled in. The first
              one will be numbered <FirstInvoiceNumber />.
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
      </section>
    </div>
  );
}
