import type { Metadata } from "next";
import { PermitIcon } from "@/components/icons";
import { OrgName } from "@/components/shell/org-text";

export const metadata: Metadata = { title: "Permits" };

export default function PermitsPage() {
  return (
    <div className="mx-auto max-w-6xl">
      <div className="pb-6">
        <h1 className="text-2xl font-extrabold tracking-tight">Permits</h1>
        <p className="mt-1 max-w-2xl text-neutral-500">
          Every permit issued at <OrgName />, with the department and reference code it was issued under.
        </p>
      </div>

      <section className="rounded-lg border border-neutral-100 bg-white px-5 py-10 sm:px-10 sm:py-14">
        <div className="max-w-2xl">
          <PermitIcon width={32} height={32} className="text-primary-600" />
          <h2 className="mt-4 text-lg font-extrabold">No permits loaded</h2>
          <p className="mt-2 text-neutral-700">
            This organisation has no permit data in the concept yet. Once permits are loaded you will be able
            to filter them by department, reference code and date range, select the ones to bill and turn them
            into invoices.
          </p>
        </div>
      </section>
    </div>
  );
}
