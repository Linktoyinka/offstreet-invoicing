import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { ArrowRightIcon } from "@/components/icons";
import { InvoiceList } from "@/components/invoices/invoice-list";
import { LedgerExportButton } from "@/components/invoices/ledger-export";
import { OrgName } from "@/components/shell/org-text";

export const metadata: Metadata = { title: "Invoices" };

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
        <div className="flex flex-wrap gap-2">
          <LedgerExportButton />
          <Link
            href="/permits"
            className="inline-flex min-h-10 items-center gap-2 rounded-md bg-primary-600 px-4 font-bold text-white hover:bg-primary-700"
          >
            Open permit list
            <ArrowRightIcon width={16} height={16} />
          </Link>
        </div>
      </div>
      <Suspense>
        <InvoiceList />
      </Suspense>
    </div>
  );
}
