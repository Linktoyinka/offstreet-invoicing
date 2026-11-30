import type { InvoicingReads, InvoicingWrites } from "@offstreet/domain";
import { ping, type Database } from "./client";

/**
 * MySQL implementation of the storage ports. Read methods and write methods
 * share a pool but are exposed to the API through separate interfaces.
 */
export class MysqlStore implements InvoicingReads, InvoicingWrites {
  readonly kind = "mysql" as const;

  constructor(private readonly db: Database) {}

  ping(): Promise<void> {
    return ping(this.db);
  }
}
