import { isCalendarDay, type PermitFilter } from "@offstreet/domain";
import { z } from "zod";
import { queryProcedure, router } from "../trpc";

const calendarDay = z.string().refine(isCalendarDay, "must be a date as YYYY-MM-DD");

/** The filters a user can set on the permit list. Shared by `list` and `matching`. */
export const permitFilterInput = z
  .object({
    organisationId: z.string().min(1).max(32),
    departmentId: z.number().int().positive().optional(),
    referenceCodeId: z.number().int().positive().optional(),
    from: calendarDay.optional(),
    to: calendarDay.optional(),
    billing: z.enum(["billable", "invoiced", "voided", "all"]).default("billable"),
    search: z.string().trim().max(20).optional(),
  })
  .refine((f) => !f.from || !f.to || f.from <= f.to, {
    message: "from must be on or before to",
    path: ["from"],
  });

/** Most permits "select all" will hand to invoice drafting in one go. */
export const SELECT_ALL_LIMIT = 2_000;

export const permitQueries = router({
  /** Departments, reference codes and date span for the filter bar. */
  filterOptions: queryProcedure
    .input(z.object({ organisationId: z.string().min(1).max(32) }))
    .query(({ ctx, input }) => ctx.reads.permitFilterOptions(input.organisationId)),

  /** One page of the permit list, newest first, with totals for the whole filter. */
  list: queryProcedure
    .input(
      z.object({
        filter: permitFilterInput,
        page: z.number().int().min(1).default(1),
        pageSize: z.number().int().min(10).max(200).default(50),
      }),
    )
    .query(({ ctx, input }) =>
      ctx.reads.listPermits(input.filter as PermitFilter, input.page, input.pageSize),
    ),

  /**
   * Every permit matching the filter (ids and amounts), for "select all N".
   * `truncated` tells the UI the filter matched more than it may select.
   */
  matching: queryProcedure.input(z.object({ filter: permitFilterInput })).query(async ({ ctx, input }) => {
    const permits = await ctx.reads.matchingPermits(input.filter as PermitFilter, SELECT_ALL_LIMIT + 1);
    return {
      permits: permits.slice(0, SELECT_ALL_LIMIT),
      truncated: permits.length > SELECT_ALL_LIMIT,
    };
  }),
});
