import { MemoryStore, type InvoicingReads, type InvoicingWrites } from "@offstreet/domain";

/**
 * Per-request context handed to every procedure.
 *
 * - `reads` and `writes` are the storage ports. Query procedures only ever
 *   see `reads`; command procedures only see `writes` (see `trpc.ts`).
 * - The clock is injected rather than read from `Date` directly so due dates
 *   and aging buckets can be tested against a fixed moment.
 * - `actor` is recorded on every change. The concept has no sign-in, so it
 *   is the sample admin shown in the top bar.
 */
export interface Context {
  reads: InvoicingReads;
  writes: InvoicingWrites;
  now: () => Date;
  actor: string;
}

export const SAMPLE_ACTOR = "Dana Whitford";

export function createContext(overrides: Partial<Context> = {}): Context {
  const store = new MemoryStore();
  return {
    reads: store,
    writes: store,
    now: () => new Date(),
    actor: SAMPLE_ACTOR,
    ...overrides,
  };
}
