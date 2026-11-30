/**
 * Storage ports. Query procedures receive only `InvoicingReads`; command
 * procedures receive `InvoicingWrites`. The MySQL layer and the in-memory
 * store both implement these, so the API never knows which one it has.
 */

export type StoreKind = "mysql" | "memory";

export interface InvoicingReads {
  readonly kind: StoreKind;
  /** Resolves when storage answers; rejects if it cannot be reached. */
  ping(): Promise<void>;
}

// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface InvoicingWrites {}
