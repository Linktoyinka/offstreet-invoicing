"use client";

import { DraftInvoicesAction } from "@/components/invoices/draft-invoices";
import { PermitList } from "./permit-list";

/** The permit list with invoicing wired into its selection bar. */
export function PermitsWorkspace() {
  return <PermitList selectionActions={(props) => <DraftInvoicesAction {...props} />} />;
}
