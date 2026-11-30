import type { Metadata } from "next";
import { Suspense } from "react";
import { PermitsWorkspace } from "@/components/permits/permits-workspace";
import { OrgName } from "@/components/shell/org-text";

export const metadata: Metadata = { title: "Permits" };

export default function PermitsPage() {
  return (
    <div className="mx-auto max-w-6xl">
      <div className="pb-5">
        <h1 className="text-2xl font-extrabold tracking-tight">Permits</h1>
        <p className="mt-1 max-w-3xl text-neutral-500">
          Every permit issued at <OrgName />, with the reference code it was issued under and the department
          that pays for it. Select the permits to bill and turn them into invoices.
        </p>
      </div>
      {/* The list reads its filters from the URL, which needs a Suspense boundary. */}
      <Suspense>
        <PermitsWorkspace />
      </Suspense>
    </div>
  );
}
