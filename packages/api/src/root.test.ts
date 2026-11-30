import { describe, expect, it } from "vitest";
import { createContext } from "./context";
import { appRouter, createCaller } from "./root";

const fixedNow = new Date("2026-11-30T15:04:00.000Z");

describe("health query", () => {
  it("reports the service as up, using the injected clock", async () => {
    const caller = createCaller(createContext({ now: () => fixedNow }));

    const result = await caller.health();

    expect(result.status).toBe("ok");
    expect(result.service).toBe("offstreet-invoicing-api");
    expect(result.checkedAt).toBeInstanceOf(Date);
    expect(result.checkedAt.toISOString()).toBe(fixedNow.toISOString());
  });

  it("is honest that no database is wired up yet", async () => {
    const caller = createCaller(createContext());

    const result = await caller.health();

    expect(result.dependencies.database).toBe("not_configured");
    expect(result.uptimeSeconds).toBeGreaterThanOrEqual(0);
  });
});

describe("router shape", () => {
  it("exposes health as a query, not a mutation", () => {
    const procedure = appRouter._def.procedures.health;
    expect(procedure._def.type).toBe("query");
  });
});
