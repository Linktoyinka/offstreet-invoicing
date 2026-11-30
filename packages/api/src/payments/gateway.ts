/**
 * The card processor, behind a port so the API can be tested without
 * network calls. `StripeGateway` is the real one; tests use a fake.
 */
export interface CheckoutRequest {
  payToken: string;
  invoiceId: number;
  invoiceNumber: string;
  organisationId: string;
  organisationName: string;
  departmentName: string;
  email: string;
  amountCents: number;
  currency: string;
  successUrl: string;
  cancelUrl: string;
}

export interface CheckoutSessionInfo {
  id: string;
  /** Stripe: "paid" once the card was charged. */
  paymentStatus: string;
  amountTotal: number | null;
  currency: string | null;
  metadata: Record<string, string>;
  /** The PaymentIntent id, recorded as the invoice's payment reference. */
  paymentIntentId: string | null;
}

export interface PaymentGateway {
  createCheckout(request: CheckoutRequest): Promise<{ id: string; url: string }>;
  retrieveCheckout(sessionId: string): Promise<CheckoutSessionInfo>;
}

/** Refuses anything but a Stripe test-mode secret key. The concept must never touch live money. */
export function assertTestModeKey(key: string): string {
  if (!key.startsWith("sk_test_")) {
    throw new Error("Only Stripe test-mode secret keys (sk_test_...) are accepted.");
  }
  return key;
}
