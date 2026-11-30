import { MAX_PERMITS_PER_DRAFT } from "@offstreet/domain";
import { z } from "zod";
import { commandProcedure, router } from "../trpc";

const organisationId = z.string().min(1).max(32);
const invoiceId = z.number().int().positive();

export const invoiceCommands = router({
  /**
   * Turns selected permits into draft invoices, one per department or per
   * ledger code. All or nothing: if any permit was billed or voided in the
   * meantime, nothing is created and the error lists those permits.
   */
  draftFromPermits: commandProcedure
    .input(
      z.object({
        organisationId,
        permitIds: z.array(z.number().int().positive()).min(1).max(MAX_PERMITS_PER_DRAFT),
        groupBy: z.enum(["department", "ledger_code"]),
      }),
    )
    .mutation(({ ctx, input }) => ctx.writes.draftInvoices({ ...input, actor: ctx.actor, now: ctx.now() })),

  /** Takes one permit off a draft; the draft is discarded if nothing is left. */
  removeDraftLine: commandProcedure
    .input(z.object({ organisationId, invoiceId, lineId: z.number().int().positive() }))
    .mutation(({ ctx, input }) => ctx.writes.removeDraftLine({ ...input, actor: ctx.actor, now: ctx.now() })),

  /** Deletes a draft and returns its permits to the billable list. */
  discardDraft: commandProcedure
    .input(z.object({ organisationId, invoiceId }))
    .mutation(async ({ ctx, input }) => {
      await ctx.writes.discardDraft({ ...input, actor: ctx.actor, now: ctx.now() });
      return { discarded: true as const };
    }),
});
