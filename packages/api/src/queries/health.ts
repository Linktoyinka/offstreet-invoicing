import { queryProcedure } from "../trpc";

const startedAt = Date.now();
const PING_TIMEOUT_MS = 3_000;

/** `memory` means the app is running on the built-in sample store, with no database configured. */
export type DatabaseStatus = "ok" | "unreachable" | "memory";

export interface Health {
  status: "ok" | "degraded";
  service: string;
  checkedAt: Date;
  uptimeSeconds: number;
  dependencies: {
    database: DatabaseStatus;
  };
}

function withTimeout(promise: Promise<void>, ms: number): Promise<void> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("timeout")), ms);
    promise.then(
      () => {
        clearTimeout(timer);
        resolve();
      },
      (error: unknown) => {
        clearTimeout(timer);
        reject(error instanceof Error ? error : new Error(String(error)));
      },
    );
  });
}

/** Liveness check: is the API up, and can it reach its storage? */
export const health = queryProcedure.query(async ({ ctx }): Promise<Health> => {
  const checkedAt = ctx.now();

  let database: DatabaseStatus = "memory";
  if (ctx.reads.kind === "mysql") {
    try {
      await withTimeout(ctx.reads.ping(), PING_TIMEOUT_MS);
      database = "ok";
    } catch {
      database = "unreachable";
    }
  }

  return {
    status: database === "unreachable" ? "degraded" : "ok",
    service: "offstreet-invoicing-api",
    checkedAt,
    uptimeSeconds: Math.max(0, Math.round((checkedAt.getTime() - startedAt) / 1000)),
    dependencies: { database },
  };
});
