import { databaseEnvSchema } from "@offstreet/db";
import { z } from "zod";

const optional = (schema: z.ZodString) =>
  z.preprocess((value) => (value === "" ? undefined : value), schema.optional());

/**
 * Every setting the dashboard reads, validated once at startup (see
 * `instrumentation.ts`). All are optional: with none set, the app runs on
 * sample data in memory. Stripe keys must be test-mode keys; this is a
 * concept and must never be pointed at a live account.
 */
export const serverEnvSchema = databaseEnvSchema.extend({
  STRIPE_SECRET_KEY: optional(
    z.string().startsWith("sk_test_", "must be a Stripe test-mode secret key (sk_test_...)"),
  ),
  STRIPE_WEBHOOK_SECRET: optional(
    z.string().startsWith("whsec_", "must be a Stripe webhook signing secret (whsec_...)"),
  ),
  NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY: optional(
    z.string().startsWith("pk_test_", "must be a Stripe test-mode publishable key (pk_test_...)"),
  ),
});

export type ServerEnv = z.infer<typeof serverEnvSchema>;
