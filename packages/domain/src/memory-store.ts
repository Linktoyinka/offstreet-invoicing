import type { InvoicingReads, InvoicingWrites } from "./ports";

/**
 * In-memory implementation of the storage ports. Unit tests use it, and the
 * dashboard falls back to it when no DATABASE_URL is configured, so the app
 * and CI run without a database.
 */
export class MemoryStore implements InvoicingReads, InvoicingWrites {
  readonly kind = "memory" as const;

  async ping(): Promise<void> {}
}
