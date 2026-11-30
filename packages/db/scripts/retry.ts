const RETRYABLE = new Set(["ECONNREFUSED", "ETIMEDOUT", "ECONNRESET", "ENOTFOUND", "PROTOCOL_CONNECTION_LOST"]);

/**
 * A freshly created hosted MySQL service refuses connections for a few
 * minutes while it starts. Retry those errors; fail fast on anything else.
 */
export async function withRetry<T>(run: () => Promise<T>, attempts = 10, delayMs = 15_000): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await run();
    } catch (error) {
      const code = (error as { code?: string }).code ?? "";
      if (!RETRYABLE.has(code) || attempt >= attempts) throw error;
      console.warn(`Database not reachable yet (${code}); retrying in ${delayMs / 1000} s (${attempt}/${attempts})`);
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  }
}
