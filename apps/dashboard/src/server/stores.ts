import "server-only";
import { createDatabase, MysqlStore } from "@offstreet/db";
import { MemoryStore, type InvoicingReads, type InvoicingWrites } from "@offstreet/domain";

interface Stores {
  reads: InvoicingReads;
  writes: InvoicingWrites;
}

// Keep one pool per server instance. In development Next reloads modules on
// every change, so the pool hangs off globalThis instead of module scope.
const globalForStores = globalThis as typeof globalThis & { offstreetStores?: Stores };

function createStores(): Stores {
  const url = process.env.DATABASE_URL;
  if (url) {
    const store = new MysqlStore(createDatabase(url, process.env.DATABASE_CA_CERT || undefined).db);
    return { reads: store, writes: store };
  }
  const store = new MemoryStore();
  return { reads: store, writes: store };
}

/** MySQL when DATABASE_URL is set, otherwise the in-memory sample store. */
export function getStores(): Stores {
  globalForStores.offstreetStores ??= createStores();
  return globalForStores.offstreetStores;
}
