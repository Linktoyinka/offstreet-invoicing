import { publicProcedure } from "../trpc";

const startedAt = Date.now();

export type DependencyStatus = "ok" | "not_configured";

export interface Health {
  status: "ok";
  service: string;
  checkedAt: Date;
  uptimeSeconds: number;
  dependencies: {
    database: DependencyStatus;
  };
}

/**
 * Read-only liveness check. The database dependency reports
 * `not_configured` until the MySQL package lands.
 */
export const health = publicProcedure.query(({ ctx }): Health => {
  const checkedAt = ctx.now();
  return {
    status: "ok",
    service: "offstreet-invoicing-api",
    checkedAt,
    uptimeSeconds: Math.max(0, Math.round((checkedAt.getTime() - startedAt) / 1000)),
    dependencies: {
      database: "not_configured",
    },
  };
});
