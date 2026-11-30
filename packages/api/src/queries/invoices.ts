import { MAX_PERMITS_PER_DRAFT } from "@offstreet/domain";
import { z } from "zod";
import { queryProcedure, router } from "../trpc";

const organisationId = z.string().min(1).max(32);

export const invoiceQueries = router({
  /** What drafting these permits would create; nothing is saved. */
  previewDrafts: queryProcedure
    .input(
      z.object({
        organisationId,
        permitIds: z.array(z.number().int().positive()).max(MAX_PERMITS_PER_DRAFT),
        groupBy: z.enum(["department", "ledger_code"]),
      }),
    )
    .query(({ ctx, input }) => ctx.reads.previewDrafts(input.organisationId, input.permitIds, input.groupBy)),

  /** Invoices newest first, optionally one status, with counts for the status tabs. */
  list: queryProcedure
    .input(
      z.object({
        organisationId,
        status: z.enum(["draft", "sent", "paid", "void"]).optional(),
        page: z.number().int().min(1).default(1),
        pageSize: z.number().int().min(10).max(100).default(25),
      }),
    )
    .query(({ ctx, input }) =>
      ctx.reads.listInvoices(
        { organisationId: input.organisationId, ...(input.status ? { status: input.status } : {}) },
        input.page,
        input.pageSize,
      ),
    ),

  /** One invoice with lines and activity; null if it is not in this organisation. */
  byId: queryProcedure
    .input(z.object({ organisationId, invoiceId: z.number().int().positive() }))
    .query(({ ctx, input }) => ctx.reads.getInvoice(input.organisationId, input.invoiceId)),
});
