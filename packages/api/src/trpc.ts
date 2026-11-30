import { initTRPC } from "@trpc/server";
import superjson from "superjson";
import type { Context } from "./context";

/**
 * superjson lets procedures return Dates without hand-written mapping on
 * the client.
 */
const t = initTRPC.context<Context>().create({
  transformer: superjson,
});

export const router = t.router;
export const createCallerFactory = t.createCallerFactory;
export const mergeRouters = t.mergeRouters;

/**
 * Base for everything in `queries/`. The context is narrowed to the read
 * port, so a query cannot change state even by accident.
 */
export const queryProcedure = t.procedure.use(({ ctx, next }) =>
  next({ ctx: { reads: ctx.reads, now: ctx.now } }),
);

/**
 * Base for everything in `commands/`. Commands get the write port and the
 * clock; they return only what the caller needs to refresh its view.
 */
export const commandProcedure = t.procedure.use(({ ctx, next }) =>
  next({ ctx: { writes: ctx.writes, now: ctx.now } }),
);
