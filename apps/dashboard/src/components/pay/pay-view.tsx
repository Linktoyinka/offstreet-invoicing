"use client";

import { formatCents } from "@offstreet/domain";
import { useMutation, useQuery } from "@tanstack/react-query";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, type ReactNode } from "react";
import { CheckIcon } from "@/components/icons";
import { buttonStyles } from "@/components/ui/modal";
import { formatCalendarDay, plural } from "@/lib/format";
import { useTRPC } from "@/trpc/client";

/** The page an external organiser opens from the "Pay by card" link in their invoice email. */
export function PayView({ token }: { token: string }) {
  const trpc = useTRPC();
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const sessionId = params.get("session_id");
  const cancelled = params.get("cancelled") === "1";

  const invoice = useQuery({ ...trpc.pay.invoice.queryOptions({ token }), retry: false });
  const checkout = useMutation(
    trpc.pay.startCheckout.mutationOptions({
      onSuccess: ({ url }) => window.location.assign(url),
    }),
  );
  const confirm = useMutation(
    trpc.pay.confirm.mutationOptions({
      onSuccess: async () => {
        await invoice.refetch();
        // Drop the session id so a reload does not confirm again (it would be harmless).
        router.replace(pathname, { scroll: false });
      },
    }),
  );

  // Back from Stripe Checkout: confirm server side, once per page load.
  const confirmed = useRef(false);
  useEffect(() => {
    if (sessionId && !confirmed.current) {
      confirmed.current = true;
      confirm.mutate({ token, sessionId });
    }
  }, [sessionId, token, confirm]);

  if (invoice.isPending) {
    return (
      <Card>
        <p aria-busy="true" className="text-neutral-500">
          Loading invoice...
        </p>
      </Card>
    );
  }
  if (invoice.isError) {
    return (
      <Card>
        <h1 className="text-xl font-extrabold">This payment link is not valid</h1>
        <p className="mt-2 text-neutral-700">
          Check the link in your invoice email, or contact the parking office that sent it.
        </p>
      </Card>
    );
  }

  const data = invoice.data;
  const money = (cents: number) => formatCents(cents, data.currency);
  const paid = data.status === "paid";

  return (
    <Card>
      <p className="text-sm font-semibold text-neutral-500">
        {data.organisationName} · {data.organisationSite}
      </p>
      <h1 className="mt-1 text-2xl font-extrabold tracking-tight">
        Invoice <span className="font-mono font-medium">{data.number}</span>
      </h1>
      <p className="mt-1 text-neutral-700">
        For {data.departmentName}: {plural(data.permitCount, "event parking permit")},{" "}
        {formatCalendarDay(data.periodStart)}
        {data.periodEnd !== data.periodStart ? ` to ${formatCalendarDay(data.periodEnd)}` : ""}.
      </p>

      <dl className="mt-6 grid grid-cols-[1fr_auto] gap-y-1.5 border-t border-neutral-100 pt-4">
        <dt className="text-neutral-500">Subtotal</dt>
        <dd className="text-right font-mono">{money(data.subtotalCents)}</dd>
        <dt className="text-neutral-500">GST ({data.taxRateBps / 100}%)</dt>
        <dd className="text-right font-mono">{money(data.taxCents)}</dd>
        <dt className="border-t border-neutral-100 pt-2 font-bold">Total</dt>
        <dd className="border-t border-neutral-100 pt-2 text-right font-mono text-xl font-medium">
          {money(data.totalCents)}
        </dd>
        {data.dueOn && !paid && (
          <>
            <dt className="text-neutral-500">Due</dt>
            <dd className="text-right">{formatCalendarDay(data.dueOn)}</dd>
          </>
        )}
      </dl>

      <div className="mt-6" aria-live="polite">
        {confirm.isPending ? (
          <p className="font-semibold">Confirming your payment with Stripe...</p>
        ) : paid ? (
          <div className="flex items-start gap-3 rounded-md bg-primary-100 p-4">
            <CheckIcon className="mt-0.5 shrink-0 text-primary-700" />
            <div>
              <p className="font-bold text-primary-700">Paid. Thank you.</p>
              <p className="mt-1 text-neutral-700">
                Stripe has confirmed the payment and {data.organisationName} has it on record. You can close
                this page.
              </p>
            </div>
          </div>
        ) : data.status === "void" ? (
          <p className="rounded-md bg-neutral-50 p-4">This invoice was cancelled. Nothing is owed on it.</p>
        ) : (
          <>
            {cancelled && !confirm.data && (
              <p className="mb-3 rounded-md bg-neutral-50 p-3 text-neutral-700">
                Payment was cancelled. Your card was not charged.
              </p>
            )}
            {confirm.data?.outcome === "pending" && (
              <p className="mb-3 rounded-md bg-neutral-50 p-3 text-neutral-700">
                Stripe has not confirmed the payment yet. Refresh this page in a minute.
              </p>
            )}
            {(checkout.error ?? confirm.error) && (
              <p role="alert" className="mb-3 rounded-md border border-red-700 p-3 text-red-700">
                {(checkout.error ?? confirm.error)!.message}
              </p>
            )}
            {data.cardAvailable ? (
              <>
                <button
                  type="button"
                  disabled={checkout.isPending}
                  onClick={() => checkout.mutate({ token })}
                  className={`${buttonStyles.primary} w-full min-h-12 text-base`}
                >
                  {checkout.isPending
                    ? "Opening secure checkout..."
                    : `Pay ${money(data.totalCents)} by card`}
                </button>
                <p className="mt-3 text-xs text-neutral-500">
                  Payment is handled by Stripe. This concept runs in Stripe test mode: use card 4242 4242 4242
                  4242, any future expiry date and any CVC. No real money moves.
                </p>
              </>
            ) : (
              <p className="rounded-md bg-neutral-50 p-3 text-neutral-700">
                Card payment is not available right now. Please remit to:
                <span className="mt-1 block whitespace-pre-line">{data.remitTo}</span>
              </p>
            )}
          </>
        )}
      </div>
    </Card>
  );
}

function Card({ children }: { children: ReactNode }) {
  return (
    <div className="mx-auto max-w-md">
      <p className="mb-4 flex items-baseline gap-1.5">
        <span className="text-lg font-extrabold tracking-tight text-primary-700">offstreet</span>
        <span className="text-xs font-semibold text-neutral-500">Invoicing</span>
      </p>
      <div className="rounded-lg border border-neutral-100 bg-white p-6 shadow-sm">{children}</div>
    </div>
  );
}
