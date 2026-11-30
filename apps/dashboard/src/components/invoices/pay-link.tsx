"use client";

import { payUrl, type InvoiceDetail } from "@offstreet/domain";
import { useState } from "react";
import { buttonStyles } from "@/components/ui/modal";

/** The card-payment link for an external organiser's sent invoice. Internal departments get none. */
export function PayLink({ detail }: { detail: InvoiceDetail }) {
  const [copied, setCopied] = useState(false);
  const { invoice } = detail;
  if (!invoice.payToken || invoice.status !== "sent") return null;
  const url = payUrl(window.location.origin, invoice.payToken);

  return (
    <section
      aria-labelledby="pay-link-heading"
      className="mb-4 flex flex-wrap items-center gap-3 rounded-lg border border-neutral-100 bg-white px-5 py-4"
    >
      <div className="min-w-0 flex-1">
        <h2 id="pay-link-heading" className="font-bold">
          Card payment link
        </h2>
        <p className="text-neutral-500">
          Sent in the invoice email. {detail.department.name} can pay by card through Stripe; the invoice is
          marked paid as soon as Stripe confirms.
        </p>
        <p className="mt-1 truncate font-mono text-xs text-neutral-700">{url}</p>
      </div>
      <div className="flex gap-2">
        <button
          type="button"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(url);
              setCopied(true);
              setTimeout(() => setCopied(false), 2000);
            } catch {
              setCopied(false);
            }
          }}
          className={buttonStyles.secondary}
        >
          <span aria-live="polite">{copied ? "Copied" : "Copy link"}</span>
        </button>
        <a href={url} target="_blank" rel="noopener" className={buttonStyles.secondary}>
          Open pay page
        </a>
      </div>
    </section>
  );
}
