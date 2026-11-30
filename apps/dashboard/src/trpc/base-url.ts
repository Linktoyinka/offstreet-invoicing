/**
 * Where the tRPC client sends requests. In the browser a relative URL is
 * enough; during server rendering we need an absolute one.
 */
export function getBaseUrl(env: Record<string, string | undefined> = process.env): string {
  if (typeof window !== "undefined") return "";
  if (env.VERCEL_URL) return `https://${env.VERCEL_URL}`;
  return `http://localhost:${env.PORT ?? 4610}`;
}
