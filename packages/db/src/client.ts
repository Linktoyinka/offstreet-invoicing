import { sql } from "drizzle-orm";
import { drizzle, type MySql2Database } from "drizzle-orm/mysql2";
import mysql from "mysql2/promise";
import { poolOptions } from "./connection";
import * as schema from "./schema";

export type Database = MySql2Database<typeof schema>;

export interface DatabaseHandle {
  db: Database;
  pool: mysql.Pool;
  close(): Promise<void>;
}

export function createDatabase(url: string, caCert?: string): DatabaseHandle {
  const pool = mysql.createPool(poolOptions(url, caCert));
  const db = drizzle(pool, { schema, mode: "default" });
  return { db, pool, close: () => pool.end() };
}

export async function ping(db: Database): Promise<void> {
  await db.execute(sql`select 1`);
}
