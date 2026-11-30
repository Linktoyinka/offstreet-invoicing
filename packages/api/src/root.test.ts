import type { InvoicingReads } from "@offstreet/domain";
import { describe, expect, it, vi } from "vitest";
import { createContext } from "./context";
import { appRouter, createCaller } from "./root";

const fixedNow = new Date("2026-11-30T15:04:00.000Z");

/** A MySQL-like read port whose only working method is `ping`. */
function mysqlReads(ping: InvoicingReads["ping"]): InvoicingReads {
  const unused = () => Promise.reject(new Error("not used in this test"));
  return {
    kind: "mysql",
    ping,
    listOrganisations: unused,
    permitFilterOptions: unused,
    listPermits: unused,
    matchingPermits: unused,
    previewDrafts: unused,
    listInvoices: unused,
    getInvoice: unused,
    listOpenInvoices: unused,
    getInvoiceByPayToken: unused,
    listPostedInvoices: unused,
  };
}

describe("health query", () => {
  it("reports the service as up, using the injected clock", async () => {
    const caller = createCaller(createContext({ now: () => fixedNow }));

    const result = await caller.health();

    expect(result.status).toBe("ok");
    expect(result.service).toBe("offstreet-invoicing-api");
    expect(result.checkedAt).toBeInstanceOf(Date);
    expect(result.checkedAt.toISOString()).toBe(fixedNow.toISOString());
  });

  it("says when it is running on the in-memory store", async () => {
    const caller = createCaller(createContext());

    const result = await caller.health();

    expect(result.dependencies.database).toBe("memory");
    expect(result.uptimeSeconds).toBeGreaterThanOrEqual(0);
  });

  it("pings MySQL and reports it reachable", async () => {
    const reads = mysqlReads(vi.fn().mockResolvedValue(undefined));
    const caller = createCaller(createContext({ reads }));

    const result = await caller.health();

    expect(reads.ping).toHaveBeenCalledOnce();
    expect(result).toMatchObject({ status: "ok", dependencies: { database: "ok" } });
  });

  it("degrades, without throwing, when MySQL cannot be reached", async () => {
    const reads = mysqlReads(
      vi.fn().mockRejectedValue(Object.assign(new Error("connect ECONNREFUSED"), { code: "ECONNREFUSED" })),
    );
    const caller = createCaller(createContext({ reads }));

    const result = await caller.health();

    expect(result).toMatchObject({ status: "degraded", dependencies: { database: "unreachable" } });
  });
});

describe("router shape", () => {
  it("exposes health as a query, not a mutation", () => {
    const procedure = appRouter._def.procedures.health;
    expect(procedure._def.type).toBe("query");
  });
});
