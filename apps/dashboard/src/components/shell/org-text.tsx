"use client";

import { useOrganisation } from "./organisation";

/** Inline organisation name for server-rendered pages. */
export function OrgName() {
  return <>{useOrganisation().current.name}</>;
}

/** The number the first invoice for the current organisation will get. */
export function FirstInvoiceNumber() {
  const { invoicePrefix } = useOrganisation().current;
  return <span className="font-mono text-neutral-900">{invoicePrefix}-2026-0001</span>;
}
