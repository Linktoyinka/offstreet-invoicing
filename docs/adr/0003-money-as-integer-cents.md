# 3. Money as integer cents

Date: 30 Nov 2026
Status: Accepted

## Context

Invoices add up permit charges and apply GST. JavaScript numbers are binary floating point, so `0.1 + 0.2 !== 0.3`. Totals that drift by a cent do not reconcile against the general ledger.

## Decision

Every amount is an integer number of cents: `INT` columns in MySQL (`amount_cents`, `subtotal_cents`, `tax_cents`, `total_cents`) and `number` values that are always whole in TypeScript. Tax rates are integer basis points (`500` = 5%). Tax is calculated once per invoice on the subtotal and rounded half up, in one function (`calculateTotals` in `packages/domain`). Formatting to dollars happens only at the edge (UI, PDF, CSV).

## Consequences

- Sums are exact; the invoice total always equals the sum of its lines plus tax.
- Every input that accepts money must convert and validate to whole cents.
- `INT` caps a single amount at about $21 million, far above any parking invoice.
