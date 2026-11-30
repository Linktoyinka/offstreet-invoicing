import type { PoolOptions } from "mysql2";

const TLS_MODES_REQUIRING_TLS = new Set(["REQUIRED", "VERIFY_CA", "VERIFY_IDENTITY"]);

export interface ConnectionSettings {
  host: string;
  port: number;
  user: string;
  password: string;
  database: string;
  /** Present when the URL asks for TLS. Certificates are always verified. */
  ssl?: { rejectUnauthorized: true };
}

/**
 * Turns a `mysql://user:pass@host:port/db?ssl-mode=REQUIRED` URL into driver
 * options. mysql2 does not understand `ssl-mode`, so it is mapped to an
 * explicit TLS setting here instead of being passed through.
 */
export function parseDatabaseUrl(url: string): ConnectionSettings {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    // Never echo the URL itself: it carries the password.
    throw new Error("DATABASE_URL is not a valid URL");
  }
  if (parsed.protocol !== "mysql:") {
    throw new Error(`DATABASE_URL must use the mysql:// scheme, got ${parsed.protocol}//`);
  }

  const database = decodeURIComponent(parsed.pathname.replace(/^\//, ""));
  if (!database) throw new Error("DATABASE_URL must name a database");

  const sslMode = (parsed.searchParams.get("ssl-mode") ?? parsed.searchParams.get("sslmode") ?? "").toUpperCase();

  return {
    host: parsed.hostname,
    port: parsed.port ? Number(parsed.port) : 3306,
    user: decodeURIComponent(parsed.username),
    password: decodeURIComponent(parsed.password),
    database,
    ...(TLS_MODES_REQUIRING_TLS.has(sslMode) ? { ssl: { rejectUnauthorized: true as const } } : {}),
  };
}

export function poolOptions(url: string): PoolOptions {
  return {
    ...parseDatabaseUrl(url),
    // Store and read DATETIME as UTC regardless of the server's zone.
    timezone: "Z",
    connectionLimit: 5,
    maxIdle: 2,
    idleTimeout: 60_000,
    enableKeepAlive: true,
    connectTimeout: 15_000,
  };
}
