import { InvoicingError } from "@offstreet/domain";
import { initTRPC, TRPCError } from "@trpc/server";
import superjson from "superjson";
import type { Context } from "./context";

const errorCodes: Record<InvoicingError["code"], TRPCError["code"]> = {
  permits_unavailable: "CONFLICT",
  nothing_selected: "BAD_REQUEST",
  too_many_permits: "BAD_REQUEST",
  invoice_not_found: "NOT_FOUND",
  not_a_draft: "CONFLICT",
  line_not_found: "NOT_FOUND",
  invalid_status: "CONFLICT",
  invalid_input: "BAD_REQUEST",
};

/**
 * superjson lets procedures return Dates without hand-written mapping on the
 * client. Business-rule errors from the domain keep their code and the
 * permit ids involved, so the UI can say exactly what went wrong.
 */
const t = initTRPC.context<Context>().create({
  transformer: superjson,
  errorFormatter({ shape, error }) {
    const cause = error.cause instanceof InvoicingError ? error.cause : null;
    return {
      ...shape,
      data: {
        ...shape.data,
        invoicing: cause ? { code: cause.code, permitIds: cause.permitIds } : null,
      },
    };
  },
});

export const router = t.router;
export const createCallerFactory = t.createCallerFactory;
export const mergeRouters = t.mergeRouters;

/** Turns a domain rule violation into the matching HTTP-level tRPC error. */
const domainErrors = t.middleware(async ({ next }) => {
  const result = await next();
  if (!result.ok && result.error.cause instanceof InvoicingError) {
    const cause = result.error.cause;
    throw new TRPCError({ code: errorCodes[cause.code], message: cause.message, cause });
  }
  return result;
});

/**
 * Base for everything in `queries/`. The context is narrowed to the read
 * port, so a query cannot change state even by accident.
 */
export const queryProcedure = t.procedure
  .use(domainErrors)
  .use(({ ctx, next }) => next({ ctx: { reads: ctx.reads, now: ctx.now } }));

/**
 * Base for everything in `commands/`. Commands get the write port, the clock
 * and the acting user; they return only what the caller needs to refresh.
 */
export const commandProcedure = t.procedure
  .use(domainErrors)
  .use(({ ctx, next }) =>
    next({ ctx: { writes: ctx.writes, now: ctx.now, actor: ctx.actor, origin: ctx.origin } }),
  );

/**
 * Base for the public card-payment procedures. They are the one place that
 * reads and writes together: starting checkout needs the invoice, and
 * confirming it writes the payment. Neither trusts an invoice id from the
 * browser; both work from the pay token.
 */
export const paymentProcedure = t.procedure.use(domainErrors).use(({ ctx, next }) =>
  next({
    ctx: { reads: ctx.reads, writes: ctx.writes, payments: ctx.payments, now: ctx.now, origin: ctx.origin },
  }),
);
