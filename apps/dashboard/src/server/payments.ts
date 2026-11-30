import "server-only";
import { StripeGateway, type PaymentGateway } from "@offstreet/api";
import { getServerEnv } from "./env";

let gateway: PaymentGateway | null | undefined;

/**
 * Stripe Checkout when a test-mode secret key is configured, otherwise none
 * (the pay page then says card payment is not available). The env schema
 * has already refused live keys at startup; StripeGateway checks again.
 */
export function getPaymentGateway(): PaymentGateway | undefined {
  if (gateway === undefined) {
    const key = getServerEnv().STRIPE_SECRET_KEY;
    gateway = key ? new StripeGateway(key) : null;
  }
  return gateway ?? undefined;
}
