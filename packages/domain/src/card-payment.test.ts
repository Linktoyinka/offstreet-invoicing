import { describe, expect, it } from "vitest";
import { acceptsCardPayment, checkCardPayment, isPayToken, newPayToken, payUrl } from "./card-payment";

describe("pay tokens", () => {
  it("are 43 base64url characters and different every time", () => {
    const tokens = new Set(Array.from({ length: 200 }, newPayToken));
    expect(tokens.size).toBe(200);
    for (const t of tokens) expect(isPayToken(t)).toBe(true);
    expect(isPayToken("12")).toBe(false);
    expect(isPayToken("a/b".padEnd(43, "c"))).toBe(false);
  });

  it("build the public link from the app origin", () => {
    expect(payUrl("https://app.example.test/", "tok")).toBe("https://app.example.test/pay/tok");
  });

  it("are only for external organisers", () => {
    expect(acceptsCardPayment("external")).toBe(true);
    expect(acceptsCardPayment("internal")).toBe(false);
  });
});

describe("checkCardPayment", () => {
  const sent = { status: "sent" as const, totalCents: 42000, paymentReference: null, payToken: "t" };
  const payment = { reference: "pi_1", amountCents: 42000, currency: "CAD", paidAt: new Date() };

  it("accepts an exact payment in the invoice currency, case-insensitively", () => {
    expect(checkCardPayment(sent, "cad", payment)).toBe("record");
  });

  it("treats the same payment reported again as already paid", () => {
    expect(checkCardPayment({ ...sent, status: "paid", paymentReference: "pi_1" }, "CAD", payment)).toBe(
      "already_paid",
    );
  });

  it("refuses partial payments, other currencies and invoices without a pay link", () => {
    expect(() => checkCardPayment(sent, "CAD", { ...payment, amountCents: 41999 })).toThrow(/does not match/);
    expect(() => checkCardPayment(sent, "CAD", { ...payment, currency: "USD" })).toThrow(/does not match/);
    expect(() => checkCardPayment({ ...sent, payToken: null }, "CAD", payment)).toThrow(
      /cannot be paid by card/,
    );
  });
});
