"use client";

import { useOrganisation } from "./organisation";

/** Inline organisation name for server-rendered pages. */
export function OrgName({ fallback = "your organisation" }: { fallback?: string }) {
  return <>{useOrganisation().current?.name ?? fallback}</>;
}

/** The number the first invoice for the current organisation will get. */
export function FirstInvoiceNumber() {
  const prefix = useOrganisation().current?.invoicePrefix ?? "INV";
  return <span className="font-mono text-neutral-900">{prefix}-2026-0001</span>;
}
