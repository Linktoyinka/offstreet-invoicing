import { MemoryStore } from "@offstreet/domain";
import { TRPCError } from "@trpc/server";
import { beforeEach, describe, expect, it } from "vitest";
import { createContext } from "../context";
import { createCaller } from "../root";

const now = new Date("2026-11-30T16:20:00.000Z");
let caller: ReturnType<typeof createCaller>;

beforeEach(() => {
  const store = MemoryStore.withSampleData();
  caller = createCaller(createContext({ reads: store, writes: store, now: () => now, actor: "Test Admin" }));
});

async function octoberAdmissions(count: number) {
  const options = await caller.permits.filterOptions({ organisationId: "qvu-main" });
  const admissions = options.departments.find((d) => d.name === "Admissions and Recruitment")!;
  const page = await caller.permits.list({
    filter: { organisationId: "qvu-main", departmentId: admissions.id, from: "2026-10-01", to: "2026-10-31" },
    pageSize: count < 10 ? 10 : count,
  });
  return page.rows.slice(0, count);
}

describe("invoice commands", () => {
  it("previews, drafts, lists and opens an invoice, recording who did it", async () => {
    const permits = await octoberAdmissions(5);
    const permitIds = permits.map((p) => p.id);

    const preview = await caller.invoices.previewDrafts({
      organisationId: "qvu-main",
      permitIds,
      groupBy: "department",
    });
    expect(preview.invoices).toHaveLength(1);
    expect(preview.invoices[0]).toMatchObject({ departmentName: "Admissions and Recruitment", lineCount: 5 });

    const { invoiceIds } = await caller.invoices.draftFromPermits({
      organisationId: "qvu-main",
      permitIds,
      groupBy: "department",
    });
    expect(invoiceIds).toHaveLength(1);

    const list = await caller.invoices.list({ organisationId: "qvu-main" });
    expect(list.counts).toEqual({ draft: 1, sent: 0, paid: 0, void: 0 });
    expect(list.rows[0]).toMatchObject({ id: invoiceIds[0], status: "draft", number: null, lineCount: 5 });
    expect(list.rows[0]!.totalCents).toBe(preview.invoices[0]!.totalCents);

    const detail = await caller.invoices.byId({ organisationId: "qvu-main", invoiceId: invoiceIds[0]! });
    expect(detail!.activity[0]).toMatchObject({ kind: "drafted", actor: "Test Admin", occurredAt: now });
  });

  it("answers a double-billing attempt with CONFLICT and the permit ids", async () => {
    const permits = await octoberAdmissions(3);
    const permitIds = permits.map((p) => p.id);
    await caller.invoices.draftFromPermits({ organisationId: "qvu-main", permitIds, groupBy: "department" });

    const error = await caller.invoices
      .draftFromPermits({ organisationId: "qvu-main", permitIds: [permitIds[0]!], groupBy: "department" })
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(TRPCError);
    expect(error).toMatchObject({ code: "CONFLICT" });
    expect((error as TRPCError).message).toMatch(/can no longer be billed/);
  });

  it("returns NOT_FOUND for another organisation's draft", async () => {
    const permits = await octoberAdmissions(1);
    const { invoiceIds } = await caller.invoices.draftFromPermits({
      organisationId: "qvu-main",
      permitIds: [permits[0]!.id],
      groupBy: "department",
    });
    await expect(
      caller.invoices.discardDraft({ organisationId: "wrh", invoiceId: invoiceIds[0]! }),
    ).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
    expect(await caller.invoices.byId({ organisationId: "wrh", invoiceId: invoiceIds[0]! })).toBeNull();
  });

  it("validates input before touching storage", async () => {
    await expect(
      caller.invoices.draftFromPermits({ organisationId: "qvu-main", permitIds: [], groupBy: "department" }),
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
  });
});
