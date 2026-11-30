import { buildAgingReport, calendarDayIn, isCalendarDay } from "@offstreet/domain";
import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { queryProcedure, router } from "../trpc";

export const reportQueries = router({
  /**
   * Receivables aging: open (sent, unpaid) invoices bucketed by days past
   * due, as of a day in the organisation's calendar (today by default).
   */
  aging: queryProcedure
    .input(
      z.object({
        organisationId: z.string().min(1).max(32),
        asOf: z.string().refine(isCalendarDay, "must be a date as YYYY-MM-DD").optional(),
      }),
    )
    .query(async ({ ctx, input }) => {
      const orgs = await ctx.reads.listOrganisations();
      const org = orgs.find((o) => o.id === input.organisationId);
      if (!org) throw new TRPCError({ code: "NOT_FOUND", message: "Organisation not found." });

      const asOf = input.asOf ?? calendarDayIn(ctx.now(), org.timezone);
      const open = await ctx.reads.listOpenInvoices(org.id);
      return { ...buildAgingReport(open, asOf), currency: org.currency };
    }),
});
