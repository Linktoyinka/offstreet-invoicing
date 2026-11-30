import Stripe from "stripe";
import {
  assertTestModeKey,
  type CheckoutRequest,
  type CheckoutSessionInfo,
  type PaymentGateway,
} from "./gateway";

/**
 * Stripe Checkout in test mode. Each session carries the invoice number,
 * id, organisation and pay token in its metadata (and on the
 * PaymentIntent), so a payment can always be traced back to its invoice.
 */
export class StripeGateway implements PaymentGateway {
  private readonly stripe: Stripe;

  constructor(secretKey: string) {
    this.stripe = new Stripe(assertTestModeKey(secretKey), {
      appInfo: { name: "Offstreet Invoicing (concept)" },
      maxNetworkRetries: 2,
    });
  }

  async createCheckout(request: CheckoutRequest): Promise<{ id: string; url: string }> {
    const metadata = {
      invoice_number: request.invoiceNumber,
      invoice_id: String(request.invoiceId),
      organisation_id: request.organisationId,
      pay_token: request.payToken,
    };
    const session = await this.stripe.checkout.sessions.create(
      {
        mode: "payment",
        customer_email: request.email,
        client_reference_id: request.invoiceNumber,
        line_items: [
          {
            quantity: 1,
            price_data: {
              currency: request.currency.toLowerCase(),
              unit_amount: request.amountCents,
              product_data: {
                name: `Invoice ${request.invoiceNumber}`,
                description: `Event parking permits for ${request.departmentName}, billed by ${request.organisationName}`,
              },
            },
          },
        ],
        metadata,
        payment_intent_data: { metadata, description: `Invoice ${request.invoiceNumber}` },
        success_url: request.successUrl,
        cancel_url: request.cancelUrl,
      },
      // One open session per invoice per minute, even if the button is pressed twice.
      { idempotencyKey: `checkout-${request.payToken}-${Math.floor(Date.now() / 60_000)}` },
    );
    if (!session.url) throw new Error("Stripe did not return a checkout URL");
    return { id: session.id, url: session.url };
  }

  async retrieveCheckout(sessionId: string): Promise<CheckoutSessionInfo> {
    const session = await this.stripe.checkout.sessions.retrieve(sessionId);
    return fromStripeSession(session);
  }
}

export function fromStripeSession(session: Stripe.Checkout.Session): CheckoutSessionInfo {
  const intent = session.payment_intent;
  return {
    id: session.id,
    paymentStatus: session.payment_status,
    amountTotal: session.amount_total,
    currency: session.currency,
    metadata: Object.fromEntries(
      Object.entries(session.metadata ?? {}).filter(([, v]) => typeof v === "string"),
    ) as Record<string, string>,
    paymentIntentId: typeof intent === "string" ? intent : (intent?.id ?? null),
  };
}
