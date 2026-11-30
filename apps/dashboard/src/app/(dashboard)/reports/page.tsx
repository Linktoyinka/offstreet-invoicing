import type { Metadata } from "next";
import { Suspense } from "react";
import { AgingReportView } from "@/components/reports/aging-report";

export const metadata: Metadata = { title: "Receivables aging" };

export default function ReportsPage() {
  return (
    <div className="mx-auto max-w-6xl">
      <div className="pb-5">
        <h1 className="text-2xl font-extrabold tracking-tight">Receivables aging</h1>
        <p className="mt-1 max-w-3xl text-neutral-500">
          Sent invoices that are not paid yet, grouped by how far past their due date they are. Pick an
          earlier date to see the position at month end.
        </p>
      </div>
      <Suspense>
        <AgingReportView />
      </Suspense>
    </div>
  );
}
