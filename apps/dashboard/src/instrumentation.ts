/**
 * Runs once when the server starts. Validating the environment here makes a
 * bad setting fail the boot with a clear message instead of failing the
 * first request that happens to read it.
 */
export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { getServerEnv } = await import("./server/env");
    getServerEnv();
  }
}
