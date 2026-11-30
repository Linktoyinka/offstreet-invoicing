# 4. Card payment confirmed on return, webhook optional

Date: 30 Nov 2026
Status: Accepted

## Context

Offstreet's roadmap asks for card payment of invoices by external event organisers. The concept uses Stripe Checkout in test mode. The usual pattern confirms payment from a `checkout.session.completed` webhook, but a webhook needs an endpoint registered in the Stripe account and a signing secret. For a concept running on borrowed test keys, nothing may be configured in that account.

## Decision

- When an invoice to an external organiser is sent, it gets a random pay token (32 bytes, base64url). The public pay page is `/pay/<token>`; invoice ids never appear in public URLs. Internal departments get no token and no card option.
- The pay page creates a Checkout Session for the exact total in the invoice currency, with the invoice number, id, organisation and pay token in the session and PaymentIntent metadata.
- Stripe returns the payer to `/pay/<token>?session_id={CHECKOUT_SESSION_ID}`. The server retrieves that session from Stripe (the browser's word is never taken), checks that its pay token matches the page, and marks the invoice paid if `payment_status` is `paid`. The PaymentIntent id is recorded as the payment reference.
- Recording is idempotent: the invoice row is locked, and the same payment reported again returns `already_paid`. A different payment for a paid invoice is refused, as is any amount or currency that does not match the total.
- `/api/stripe/webhook` also handles `checkout.session.completed`, with signature verification on the raw body, through the same code. It answers 503 when `STRIPE_WEBHOOK_SECRET` is not set.
- Only `sk_test_` keys are accepted, checked at server start and again when the Stripe client is built.

## Consequences

- Card payment works with nothing configured in the Stripe account beyond the test keys.
- If the payer closes the tab after paying but before the return page loads, the invoice stays open: without a webhook nothing tells the app. Staff can mark it paid with the PaymentIntent reference from Stripe, and the pay page would refuse a second checkout only once it is marked. In production the webhook would be switched on as well; both paths can run without double-recording.
- Checkout's inline `price_data` makes Stripe create a product record per session in the test account. That is a side effect of the session call, not configuration.
