import { MemoryStore, type InvoiceDetail } from "@offstreet/domain";
import Stripe from "stripe";
import { beforeEach, describe, expect, it } from "vitest";
import { createContext } from "../context";
import { createCaller } from "../root";
import type { CheckoutRequest, CheckoutSessionInfo, PaymentGateway } from "./gateway";
import { StripeGateway } from "./stripe-gateway";
import { handleStripeWebhook } from "./webhook";

const NOW = new Date("2026-11-30T17:00:00.000Z");
const ORIGIN = "https://invoicing.example.test";

/** Records checkout requests and returns whatever session a test sets up. */
class FakeGateway implements PaymentGateway {
  requests: CheckoutRequest[] = [];
  sessions = new Map<string, CheckoutSessionInfo>();
  async createCheckout(request: CheckoutRequest) {
    this.requests.push(request);
    return { id: "cs_test_fake1", url: "https://checkout.stripe.com/c/pay/cs_test_fake1" };
  }
  async retrieveCheckout(sessionId: string) {
    const session = this.sessions.get(sessionId);
    if (!session) throw new Error("No such session");
    return session;
  }
}

let store: MemoryStore;
let gateway: FakeGateway;
let external: InvoiceDetail;
let internal: InvoiceDetail;

const callerWith = (payments?: PaymentGateway) =>
  createCaller(createContext({ reads: store, writes: store, now: () => NOW, origin: ORIGIN, payments }));

async function sentInvoice(organisationId: string, code: string): Promise<InvoiceDetail> {
  const options = await store.permitFilterOptions(organisationId);
  const reference = options.referenceCodes.find((r) => r.code === code)!;
  const page = await store.listPermits(
    { organisationId, referenceCodeId: reference.id, billing: "billable" },
    1,
    4,
  );
  const caller = callerWith();
  const { invoiceIds } = await caller.invoices.draftFromPermits({
    organisationId,
    permitIds: page.rows.map((r) => r.id),
    groupBy: "department",
  });
  await caller.invoices.send({ organisationId, invoiceId: invoiceIds[0]! });
  return (await store.getInvoice(organisationId, invoiceIds[0]!))!;
}

const paidSession = (
  detail: InvoiceDetail,
  overrides: Partial<CheckoutSessionInfo> = {},
): CheckoutSessionInfo => ({
  id: "cs_test_fake1",
  paymentStatus: "paid",
  amountTotal: detail.invoice.totalCents,
  currency: "cad",
  metadata: { pay_token: detail.invoice.payToken!, invoice_number: detail.invoice.number! },
  paymentIntentId: "pi_test_3Qabc",
  ...overrides,
});

beforeEach(async () => {
  store = MemoryStore.withSampleData();
  gateway = new FakeGateway();
  external = await sentInvoice("qvu-main", "NLV-U17");
  internal = await sentInvoice("qvu-main", "ADM-TOUR");
});

describe("public pay page", () => {
  it("shows totals only, never plates or permit lines", async () => {
    const view = await callerWith(gateway).pay.invoice({ token: external.invoice.payToken! });
    expect(view).toMatchObject({
      number: external.invoice.number,
      departmentName: "Northern Lights Volleyball Club",
      totalCents: external.invoice.totalCents,
      taxRateBps: 500,
      permitCount: 4,
      cardAvailable: true,
    });
    expect(JSON.stringify(view)).not.toContain(external.lines[0]!.plate);
  });

  it("puts the pay link in the email sent to the organiser", () => {
    expect(external.emails[0]!.body).toContain(`${ORIGIN}/pay/${external.invoice.payToken}`);
  });

  it("does not exist for internal departments or unknown tokens", async () => {
    expect(internal.invoice.payToken).toBeNull();
    await expect(callerWith(gateway).pay.invoice({ token: "A".repeat(43) })).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
    await expect(callerWith(gateway).pay.invoice({ token: "1" })).rejects.toMatchObject({
      code: "BAD_REQUEST",
    });
  });
});

describe("checkout", () => {
  it("opens a session for the exact total in CAD, with the invoice in its metadata and return URLs", async () => {
    const { url } = await callerWith(gateway).pay.startCheckout({ token: external.invoice.payToken! });
    expect(url).toMatch(/^https:\/\/checkout\.stripe\.com\//);
    expect(gateway.requests[0]).toMatchObject({
      payToken: external.invoice.payToken,
      invoiceNumber: external.invoice.number,
      amountCents: external.invoice.totalCents,
      currency: "CAD",
      email: "events@nlvolleyball.example.org",
      successUrl: `${ORIGIN}/pay/${external.invoice.payToken}?session_id={CHECKOUT_SESSION_ID}`,
      cancelUrl: `${ORIGIN}/pay/${external.invoice.payToken}?cancelled=1`,
    });
  });

  it("refuses when card payments are not configured", async () => {
    await expect(
      callerWith(undefined).pay.startCheckout({ token: external.invoice.payToken! }),
    ).rejects.toMatchObject({ code: "PRECONDITION_FAILED" });
  });

  it("confirms on return without a webhook, once, recording the PaymentIntent", async () => {
    gateway.sessions.set("cs_test_fake1", paidSession(external));
    const caller = callerWith(gateway);
    const input = { token: external.invoice.payToken!, sessionId: "cs_test_fake1" };

    expect(await caller.pay.confirm(input)).toEqual({ outcome: "paid" });
    expect(await caller.pay.confirm(input)).toEqual({ outcome: "already_paid" });

    const after = (await store.getInvoice("qvu-main", external.invoice.id))!;
    expect(after.invoice).toMatchObject({ status: "paid", paymentReference: "pi_test_3Qabc" });
    await expect(caller.pay.startCheckout({ token: input.token })).rejects.toMatchObject({
      code: "CONFLICT",
    });
  });

  it("leaves the invoice open while Stripe says unpaid", async () => {
    gateway.sessions.set("cs_test_fake1", paidSession(external, { paymentStatus: "unpaid" }));
    const result = await callerWith(gateway).pay.confirm({
      token: external.invoice.payToken!,
      sessionId: "cs_test_fake1",
    });
    expect(result).toEqual({ outcome: "pending" });
    expect((await store.getInvoice("qvu-main", external.invoice.id))!.invoice.status).toBe("sent");
  });

  it("will not let one invoice's session settle another invoice", async () => {
    const other = await sentInvoice("qvu-main", "PRL-REGIONAL");
    gateway.sessions.set("cs_test_fake1", paidSession(other));
    await expect(
      callerWith(gateway).pay.confirm({ token: external.invoice.payToken!, sessionId: "cs_test_fake1" }),
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
  });
});

describe("webhook", () => {
  const secret = "whsec_test_offstreet_contract";

  function signedEvent(type: string, session: CheckoutSessionInfo) {
    const payload = JSON.stringify({
      id: "evt_test_1",
      object: "event",
      type,
      data: {
        object: {
          id: session.id,
          object: "checkout.session",
          payment_status: session.paymentStatus,
          amount_total: session.amountTotal,
          currency: session.currency,
          metadata: session.metadata,
          payment_intent: session.paymentIntentId,
        },
      },
    });
    return { payload, signature: Stripe.webhooks.generateTestHeaderString({ payload, secret }) };
  }

  it("answers 503 when no signing secret is configured", async () => {
    const { payload, signature } = signedEvent("checkout.session.completed", paidSession(external));
    const result = await handleStripeWebhook({
      payload,
      signature,
      secret: undefined,
      writes: store,
      now: NOW,
    });
    expect(result.status).toBe(503);
  });

  it("rejects bad or missing signatures", async () => {
    const { payload } = signedEvent("checkout.session.completed", paidSession(external));
    const forged = Stripe.webhooks.generateTestHeaderString({ payload, secret: "whsec_someone_else" });
    expect(
      (await handleStripeWebhook({ payload, signature: forged, secret, writes: store, now: NOW })).status,
    ).toBe(400);
    expect(
      (await handleStripeWebhook({ payload, signature: null, secret, writes: store, now: NOW })).status,
    ).toBe(400);
  });

  it("marks the invoice paid on checkout.session.completed, idempotently", async () => {
    const { payload, signature } = signedEvent("checkout.session.completed", paidSession(external));
    const first = await handleStripeWebhook({ payload, signature, secret, writes: store, now: NOW });
    const again = await handleStripeWebhook({ payload, signature, secret, writes: store, now: NOW });
    expect(first).toEqual({ status: 200, body: { received: true, outcome: "paid", invoiceId: undefined } });
    expect(again.body.outcome).toBe("already_paid");
    expect((await store.getInvoice("qvu-main", external.invoice.id))!.invoice.status).toBe("paid");
  });

  it("acknowledges and ignores other events", async () => {
    const { payload, signature } = signedEvent("payment_intent.created", paidSession(external));
    const result = await handleStripeWebhook({ payload, signature, secret, writes: store, now: NOW });
    expect(result).toEqual({ status: 200, body: { received: true, outcome: "ignored" } });
  });
});

describe("StripeGateway", () => {
  it("refuses live keys before making any call", () => {
    expect(() => new StripeGateway("sk_live_51abc")).toThrow(/test-mode/);
    expect(() => new StripeGateway("rk_test_51abc")).toThrow(/test-mode/);
    expect(() => new StripeGateway("sk_test_51abc")).not.toThrow();
  });
});
