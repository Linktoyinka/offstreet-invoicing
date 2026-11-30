import { handleStripeWebhook } from "@offstreet/api";
import { getServerEnv } from "@/server/env";
import { getStores } from "@/server/stores";

/**
 * POST /api/stripe/webhook (optional).
 * Card payments are confirmed on the checkout return page, so the app works
 * without this. If STRIPE_WEBHOOK_SECRET is set, Stripe can also deliver
 * checkout.session.completed here; the signature is verified on the raw
 * body. Without the secret the route answers 503.
 */
export async function POST(request: Request) {
  const payload = await request.text();
  const { writes } = await getStores();
  const result = await handleStripeWebhook({
    payload,
    signature: request.headers.get("stripe-signature"),
    secret: getServerEnv().STRIPE_WEBHOOK_SECRET,
    writes,
    now: new Date(),
  });
  return Response.json(result.body, { status: result.status });
}
