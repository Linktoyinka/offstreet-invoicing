import "server-only";
import { createDatabase, MysqlStore } from "@offstreet/db";
import { MemoryStore, type InvoicingReads, type InvoicingWrites } from "@offstreet/domain";
import { getServerEnv } from "./env";

interface Stores {
  reads: InvoicingReads;
  writes: InvoicingWrites;
}

// Keep one pool per server instance. In development Next reloads modules on
// every change, so the pool hangs off globalThis instead of module scope.
const globalForStores = globalThis as typeof globalThis & { offstreetStores?: Stores };

function createStores(): Stores {
  const env = getServerEnv();
  if (env.DATABASE_URL) {
    const store = new MysqlStore(createDatabase(env.DATABASE_URL, env.DATABASE_CA_CERT).db);
    return { reads: store, writes: store };
  }
  const store = MemoryStore.withSampleData();
  return { reads: store, writes: store };
}

/** MySQL when DATABASE_URL is set, otherwise the in-memory sample store. */
export function getStores(): Stores {
  globalForStores.offstreetStores ??= createStores();
  return globalForStores.offstreetStores;
}
