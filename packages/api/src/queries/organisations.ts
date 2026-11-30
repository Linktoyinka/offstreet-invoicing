import { queryProcedure, router } from "../trpc";

/** Organisations the signed-in admin can switch between. */
export const organisationQueries = router({
  list: queryProcedure.query(({ ctx }) => ctx.reads.listOrganisations()),
});
