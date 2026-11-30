/** GST on parking charged to outside organisers. Internal bill-backs carry no tax. */
export const GST_RATE_BPS = 500;

export interface Totals {
  subtotalCents: number;
  taxCents: number;
  totalCents: number;
}

/**
 * Tax is worked out once on the invoice subtotal and rounded half up to the
 * cent, which is how a single GST line is shown on a Canadian invoice.
 */
export function calculateTotals(lineAmountsCents: readonly number[], taxRateBps: number): Totals {
  for (const amount of lineAmountsCents) {
    if (!Number.isInteger(amount)) throw new Error(`Line amount must be whole cents, got ${amount}`);
  }
  if (!Number.isInteger(taxRateBps) || taxRateBps < 0) {
    throw new Error(`Tax rate must be a non-negative whole number of basis points, got ${taxRateBps}`);
  }

  const subtotalCents = lineAmountsCents.reduce((sum, amount) => sum + amount, 0);
  const taxCents = Math.floor((subtotalCents * taxRateBps + 5_000) / 10_000);
  return { subtotalCents, taxCents, totalCents: subtotalCents + taxCents };
}

const formatters = new Map<string, Intl.NumberFormat>();

export function formatCents(cents: number, currency = "CAD"): string {
  let formatter = formatters.get(currency);
  if (!formatter) {
    formatter = new Intl.NumberFormat("en-CA", {
      style: "currency",
      currency,
      currencyDisplay: "narrowSymbol",
    });
    formatters.set(currency, formatter);
  }
  return formatter.format(cents / 100);
}
