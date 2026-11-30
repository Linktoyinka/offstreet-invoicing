import { commands } from "./commands";
import { queries } from "./queries";
import { createCallerFactory, mergeRouters } from "./trpc";

/**
 * Reads and writes live in separate routers and are merged at the root, so
 * the client calls `trpc.health` while the server code stays split by intent.
 */
export const appRouter = mergeRouters(queries, commands);

export type AppRouter = typeof appRouter;

export const createCaller = createCallerFactory(appRouter);
