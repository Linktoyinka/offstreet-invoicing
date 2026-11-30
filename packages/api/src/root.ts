import { commands } from "./commands";
import { payRouter } from "./payments/router";
import { queries } from "./queries";
import { createCallerFactory, mergeRouters, router } from "./trpc";

/**
 * Reads and writes live in separate folders and meet here. A namespace with
 * both (invoices) merges its query router and its command router, so the
 * client calls `trpc.invoices.list` and `trpc.invoices.draftFromPermits`
 * while the server code stays split by intent.
 */
export const appRouter = router({
  health: queries.health,
  organisations: queries.organisations,
  permits: queries.permits,
  invoices: mergeRouters(queries.invoices, commands.invoices),
  reports: queries.reports,
  exports: queries.exports,
  /** Public: the card-payment page for external organisers, addressed by pay token. */
  pay: payRouter,
});

export type AppRouter = typeof appRouter;

export const createCaller = createCallerFactory(appRouter);
