import type { PoolOptions } from "mysql2";

const TLS_MODES_REQUIRING_TLS = new Set(["REQUIRED", "VERIFY_CA", "VERIFY_IDENTITY"]);

export interface ConnectionSettings {
  host: string;
  port: number;
  user: string;
  password: string;
  database: string;
  /** Present when the URL asks for TLS. Certificates are always verified. */
  ssl?: { rejectUnauthorized: true; ca?: string };
}

/**
 * Turns a `mysql://user:pass@host:port/db?ssl-mode=REQUIRED` URL into driver
 * options. mysql2 does not understand `ssl-mode`, so it is mapped to an
 * explicit TLS setting here instead of being passed through.
 */
export function parseDatabaseUrl(url: string, caCert?: string): ConnectionSettings {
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
    ...(TLS_MODES_REQUIRING_TLS.has(sslMode)
      ? { ssl: { rejectUnauthorized: true as const, ...(caCert ? { ca: normalisePem(caCert) } : {}) } }
      : {}),
  };
}

/**
 * Managed MySQL services such as Aiven sign server certificates with a
 * per-project CA that is not in Node's trust store. Pass that CA (PEM) so the
 * certificate can still be verified. Env files often hold it on one line with
 * literal "\n" sequences; those are turned back into newlines.
 */
export function normalisePem(pem: string): string {
  const text = pem.replaceAll("\\n", "\n");
  if (!text.includes("-----BEGIN CERTIFICATE-----")) {
    throw new Error("DATABASE_CA_CERT must be a PEM certificate");
  }
  return `${text.trim()}\n`;
}

export function poolOptions(url: string, caCert?: string): PoolOptions {
  return {
    ...parseDatabaseUrl(url, caCert),
    // Store and read DATETIME as UTC regardless of the server's zone.
    timezone: "Z",
    connectionLimit: 5,
    maxIdle: 2,
    idleTimeout: 60_000,
    enableKeepAlive: true,
    connectTimeout: 15_000,
  };
}
