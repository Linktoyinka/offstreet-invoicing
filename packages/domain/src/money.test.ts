import { describe, expect, it } from "vitest";
import { GST_RATE_BPS, calculateTotals, formatCents } from "./money";

describe("calculateTotals", () => {
  it("adds lines and applies no tax for internal bill-backs", () => {
    expect(calculateTotals([1200, 1200, 850], 0)).toEqual({
      subtotalCents: 3250,
      taxCents: 0,
      totalCents: 3250,
    });
  });

  it("applies 5% GST on the subtotal, rounding half up to the cent", () => {
    // 5% of $12.50 is 62.5 cents -> 63
    expect(calculateTotals([1250], GST_RATE_BPS)).toEqual({
      subtotalCents: 1250,
      taxCents: 63,
      totalCents: 1313,
    });
    // 5% of $12.49 is 62.45 cents -> 62
    expect(calculateTotals([1249], GST_RATE_BPS).taxCents).toBe(62);
  });

  it("handles an empty invoice", () => {
    expect(calculateTotals([], GST_RATE_BPS)).toEqual({ subtotalCents: 0, taxCents: 0, totalCents: 0 });
  });

  it("rejects fractional cents", () => {
    expect(() => calculateTotals([10.5], 0)).toThrow(/whole cents/);
  });
});

describe("formatCents", () => {
  it("formats Canadian dollars", () => {
    expect(formatCents(123456)).toBe("$1,234.56");
    expect(formatCents(-500)).toBe("-$5.00");
  });
});
