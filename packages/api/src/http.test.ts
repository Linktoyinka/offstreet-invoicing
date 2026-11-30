import { fetchRequestHandler } from "@trpc/server/adapters/fetch";
import superjson from "superjson";
import { describe, expect, it } from "vitest";
import { createContext } from "./context";
import { appRouter } from "./root";

/**
 * Exercises the same fetch adapter the Next.js route handler uses, so the
 * wire format (superjson envelope, batching) is covered without a browser.
 */
function handle(url: string) {
  return fetchRequestHandler({
    endpoint: "/api/trpc",
    req: new Request(url),
    router: appRouter,
    createContext: () => createContext({ now: () => new Date("2026-11-30T09:30:00.000Z") }),
  });
}

describe("HTTP adapter", () => {
  it("serves health over GET with a superjson-encoded Date", async () => {
    const res = await handle("http://localhost/api/trpc/health");
    expect(res.status).toBe(200);

    const body = (await res.json()) as { result: { data: { json: unknown; meta?: unknown } } };
    const data = superjson.deserialize<{ checkedAt: Date }>(body.result.data as never);

    expect(data.checkedAt).toBeInstanceOf(Date);
    expect(data.checkedAt.toISOString()).toBe("2026-11-30T09:30:00.000Z");
  });

  it("returns 404 for a procedure that does not exist", async () => {
    const res = await handle("http://localhost/api/trpc/invoices.archive");
    expect(res.status).toBe(404);
  });
});
