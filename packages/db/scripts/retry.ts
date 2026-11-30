const RETRYABLE = new Set([
  "ECONNREFUSED",
  "ETIMEDOUT",
  "ECONNRESET",
  "ENOTFOUND",
  "PROTOCOL_CONNECTION_LOST",
]);

interface DbError {
  code?: string;
  message?: string;
  cause?: DbError;
}

/** Drizzle wraps driver errors; the driver's code sits on `cause`. */
function errorCode(error: unknown): string {
  const e = error as DbError;
  return e?.code ?? e?.cause?.code ?? "";
}

/** First line of the error plus the driver cause. Never includes the URL. */
export function describeDbError(error: unknown): string {
  const e = error as DbError;
  const head = (e?.message ?? String(error)).split("\n")[0]?.trim() ?? "";
  const cause = e?.cause ? ` (${e.cause.code ?? ""} ${e.cause.message ?? ""})` : "";
  return `${head}${cause}`;
}

/**
 * A freshly created hosted MySQL service refuses connections for a few
 * minutes while it starts. Retry those errors; fail fast on anything else.
 */
export async function withRetry<T>(run: () => Promise<T>, attempts = 10, delayMs = 15_000): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await run();
    } catch (error) {
      const code = errorCode(error);
      if (!RETRYABLE.has(code) || attempt >= attempts) throw error;
      console.warn(
        `Database not reachable yet (${code}); retrying in ${delayMs / 1000} s (${attempt}/${attempts})`,
      );
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  }
}
