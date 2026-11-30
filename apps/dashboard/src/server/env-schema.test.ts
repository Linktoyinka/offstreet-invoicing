import { parseEnv } from "@offstreet/db";
import { describe, expect, it } from "vitest";
import { serverEnvSchema } from "./env-schema";

describe("serverEnvSchema", () => {
  it("allows an empty environment (in-memory sample data, no payments)", () => {
    expect(parseEnv(serverEnvSchema, {})).toEqual({});
  });

  it("accepts Stripe test-mode keys", () => {
    const env = parseEnv(serverEnvSchema, {
      STRIPE_SECRET_KEY: "sk_test_51Example",
      STRIPE_WEBHOOK_SECRET: "whsec_example",
      NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY: "pk_test_51Example",
    });
    expect(env.STRIPE_SECRET_KEY).toBe("sk_test_51Example");
  });

  it("refuses live Stripe keys", () => {
    expect(() => parseEnv(serverEnvSchema, { STRIPE_SECRET_KEY: "sk_live_51Example" })).toThrow(
      /STRIPE_SECRET_KEY must be a Stripe test-mode secret key/,
    );
    expect(() => parseEnv(serverEnvSchema, { NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY: "pk_live_1" })).toThrow(
      /NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY/,
    );
  });
});
