import type { InvoicingReads, InvoicingWrites } from "./ports";
import { buildSampleData, type SampleDataset } from "./sample-data";

const emptyDataset = (): SampleDataset => ({
  organisations: [],
  departments: [],
  ledgerCodes: [],
  referenceCodes: [],
  events: [],
  permits: [],
});

/**
 * In-memory implementation of the storage ports. Unit tests use it, and the
 * dashboard falls back to it when no DATABASE_URL is configured, so the app
 * and CI run without a database.
 */
export class MemoryStore implements InvoicingReads, InvoicingWrites {
  readonly kind = "memory" as const;
  protected readonly data: SampleDataset;

  /** Starts from a copy of `data`, so tests can change it freely. */
  constructor(data: SampleDataset = emptyDataset()) {
    this.data = structuredClone(data);
  }

  /** A store loaded with the same sample data the MySQL seed script writes. */
  static withSampleData(): MemoryStore {
    return new MemoryStore(buildSampleData());
  }

  async ping(): Promise<void> {}
}
