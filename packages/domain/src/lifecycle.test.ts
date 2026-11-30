import { describe, expect, it } from "vitest";
import {
  assertEmail,
  assertPaidOn,
  assertTransition,
  formatInvoiceNumber,
  invoiceEmail,
  issueDates,
} from "./lifecycle";
import type { InvoiceDetail } from "./read-models";

describe("invoice lifecycle rules", () => {
  it("allows only draft -> sent -> paid, and sent -> void", () => {
    expect(() => assertTransition({ status: "draft" }, "send")).not.toThrow();
    expect(() => assertTransition({ status: "sent" }, "pay")).not.toThrow();
    expect(() => assertTransition({ status: "sent" }, "void")).not.toThrow();
    expect(() => assertTransition({ status: "paid" }, "void")).toThrow(/A paid invoice cannot be voided/);
    expect(() => assertTransition({ status: "draft" }, "pay")).toThrow(/Only sent invoices/);
  });

  it("numbers invoices per prefix and year", () => {
    expect(formatInvoiceNumber("QVU", 2026, 7)).toBe("QVU-2026-0007");
    expect(formatInvoiceNumber("WRH", 2027, 12345)).toBe("WRH-2027-12345");
  });

  it("dates an invoice in the organisation's calendar", () => {
    // 04:30 UTC on 1 Jan 2027 is still 31 Dec 2026 in Regina: the number takes 2026.
    expect(issueDates(new Date("2027-01-01T04:30:00Z"), "America/Regina", 30)).toEqual({
      issuedOn: "2026-12-31",
      dueOn: "2027-01-30",
      year: 2026,
    });
  });

  it("checks emails and payment dates", () => {
    expect(assertEmail(" a.b@qvu.example.ca ")).toBe("a.b@qvu.example.ca");
    expect(() => assertEmail("ab@")).toThrow();
    expect(assertPaidOn("2026-11-20", "2026-11-01", "2026-11-30")).toBe("2026-11-20");
    expect(() => assertPaidOn("2026-12-01", "2026-11-01", "2026-11-30")).toThrow(/future/);
    expect(() => assertPaidOn("2026-10-31", "2026-11-01", "2026-11-30")).toThrow(/before the invoice/);
  });
});

describe("invoiceEmail", () => {
  const detail = {
    invoice: { periodStart: "2026-10-01", periodEnd: "2026-10-31", totalCents: 104725, taxCents: 0 },
    organisation: {
      name: "Qu'Appelle Valley University",
      site: "Main campus",
      currency: "CAD",
      paymentTermsDays: 30,
      remitTo: "Parking Services",
    },
    department: { name: "Facilities Management", contactName: "Darren Kowalchuk", kind: "internal" },
    ledgerCode: "1-60200-7210",
    lines: new Array(71).fill({}),
  } as unknown as InvoiceDetail;

  it("writes a plain-text email with the number, total, due date and ledger code", () => {
    const email = invoiceEmail(detail, "QVU-2026-0003", "2026-12-30");
    expect(email.subject).toBe(
      "Invoice QVU-2026-0003 from Qu'Appelle Valley University: $1,047.25 due 2026-12-30",
    );
    expect(email.body).toContain("Hello Darren Kowalchuk,");
    expect(email.body).toContain("Permits: 71");
    expect(email.body).toContain("Ledger code: 1-60200-7210");
    expect(email.body).toContain("journal entry");
  });
});
