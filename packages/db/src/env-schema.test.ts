import { describe, expect, it } from "vitest";
import { databaseEnvSchema, parseEnv } from "./env-schema";

describe("databaseEnvSchema", () => {
  it("accepts no database at all, so the app can run in memory", () => {
    expect(parseEnv(databaseEnvSchema, {})).toEqual({});
    expect(parseEnv(databaseEnvSchema, { DATABASE_URL: "" })).toEqual({});
  });

  it("accepts a MySQL URL", () => {
    const env = parseEnv(databaseEnvSchema, { DATABASE_URL: "mysql://u:p@db.internal:3306/offstreet" });
    expect(env.DATABASE_URL).toBe("mysql://u:p@db.internal:3306/offstreet");
  });

  it("names the bad keys without echoing their values", () => {
    const secret = "postgres://admin:hunter2@db/prod";
    const run = () => parseEnv(databaseEnvSchema, { DATABASE_URL: secret, DATABASE_CA_CERT: "nope" });

    expect(run).toThrow(/DATABASE_URL must be a mysql:\/\/ URL/);
    expect(run).toThrow(/DATABASE_CA_CERT must be a PEM certificate/);
    expect(run).not.toThrow(/hunter2/);
  });
});
