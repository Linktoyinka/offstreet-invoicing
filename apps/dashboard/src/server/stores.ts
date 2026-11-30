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
const globalForStores = globalThis as typeof globalThis & { offstreetStores?: Promise<Stores> };

async function createStores(): Promise<Stores> {
  const env = getServerEnv();
  if (env.DATABASE_URL) {
    const store = new MysqlStore(createDatabase(env.DATABASE_URL, env.DATABASE_CA_CERT).db);
    return { reads: store, writes: store };
  }
  // Same permits and invoicing history `db:seed` writes, so the demo looks
  // the same with or without a database.
  const store = await MemoryStore.withSampleHistory();
  return { reads: store, writes: store };
}

/** MySQL when DATABASE_URL is set, otherwise the in-memory sample store. */
export function getStores(): Promise<Stores> {
  globalForStores.offstreetStores ??= createStores();
  return globalForStores.offstreetStores;
}
