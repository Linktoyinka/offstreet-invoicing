import { InvoicingError, type InvoicingWrites } from "@offstreet/domain";
import Stripe from "stripe";
import { fromStripeSession } from "./stripe-gateway";
import { SessionMismatchError, settleCheckout } from "./settle";

export interface WebhookResult {
  status: number;
  body: { received: boolean; outcome?: string; error?: string };
}

/**
 * Handles a Stripe webhook delivery. Optional: card payments are confirmed
 * on the checkout return page without it. When STRIPE_WEBHOOK_SECRET is not
 * configured the endpoint answers 503 rather than accepting unsigned events.
 */
export async function handleStripeWebhook(input: {
  payload: string;
  signature: string | null;
  secret: string | undefined;
  writes: InvoicingWrites;
  now: Date;
}): Promise<WebhookResult> {
  if (!input.secret) {
    return { status: 503, body: { received: false, error: "Webhook signing secret is not configured" } };
  }
  if (!input.signature)
    return { status: 400, body: { received: false, error: "Missing Stripe-Signature header" } };

  let event: Stripe.Event;
  try {
    event = Stripe.webhooks.constructEvent(input.payload, input.signature, input.secret);
  } catch {
    return { status: 400, body: { received: false, error: "Invalid signature" } };
  }

  if (
    event.type !== "checkout.session.completed" &&
    event.type !== "checkout.session.async_payment_succeeded"
  ) {
    // Acknowledge everything else so Stripe does not retry it.
    return { status: 200, body: { received: true, outcome: "ignored" } };
  }

  try {
    const result = await settleCheckout(input.writes, fromStripeSession(event.data.object), input.now);
    return { status: 200, body: { received: true, outcome: result.outcome } };
  } catch (error) {
    if (error instanceof SessionMismatchError || error instanceof InvoicingError) {
      // Not ours, or a rule refused it: retrying will not help.
      return { status: 200, body: { received: true, outcome: "rejected", error: error.message } };
    }
    throw error;
  }
}
