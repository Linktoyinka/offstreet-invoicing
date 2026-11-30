/**
 * Storage ports. Query procedures receive only `InvoicingReads`; command
 * procedures receive `InvoicingWrites`. The MySQL layer and the in-memory
 * store both implement these, so the API never knows which one it has.
 */

import type { PermitAmount, PermitFilter, PermitFilterOptions, PermitPage } from "./read-models";
import type { Organisation } from "./types";

/** Which implementation is behind the ports; reported by the health query. */
export type StoreKind = "mysql" | "memory";

/** Everything a query may do: read, never change. */
export interface InvoicingReads {
  readonly kind: StoreKind;
  /** Resolves when storage answers; rejects if it cannot be reached. */
  ping(): Promise<void>;

  /** Every organisation, by name then site. */
  listOrganisations(): Promise<Organisation[]>;
  /** Departments, reference codes and the date span used to build permit filters. */
  permitFilterOptions(organisationId: string): Promise<PermitFilterOptions>;
  /** One page of permits, newest first, with totals across every page. */
  listPermits(filter: PermitFilter, page: number, pageSize: number): Promise<PermitPage>;
  /** Ids and amounts of every matching permit (up to `limit`), for "select all". */
  matchingPermits(filter: PermitFilter, limit: number): Promise<PermitAmount[]>;
}

/**
 * Everything a command may do. Each method is one state change that either
 * fully happens or does not (one transaction in MySQL). Methods are added
 * as the invoicing commands land.
 */
// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface InvoicingWrites {}
