/**
 * Per-request context handed to every procedure.
 *
 * The clock is injected rather than read from `Date` directly so that
 * queries (and later, invoice due dates and aging buckets) can be tested
 * against a fixed point in time.
 */
export interface Context {
  now: () => Date;
}

export function createContext(overrides: Partial<Context> = {}): Context {
  return {
    now: () => new Date(),
    ...overrides,
  };
}
