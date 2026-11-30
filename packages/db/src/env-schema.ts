import { z } from "zod";
import { normalisePem, parseDatabaseUrl } from "./connection";

/** Treat `KEY=` (empty) the same as a missing key. */
const optionalString = z.preprocess((value) => (value === "" ? undefined : value), z.string().optional());

function passes(check: (value: string) => unknown) {
  return (value: string | undefined) => {
    if (value === undefined) return true;
    try {
      check(value);
      return true;
    } catch {
      return false;
    }
  };
}

/**
 * Database settings. Both are optional: without DATABASE_URL the dashboard
 * runs on the in-memory store. Messages never include the values.
 */
export const databaseEnvSchema = z.object({
  DATABASE_URL: optionalString.refine(passes(parseDatabaseUrl), {
    message: "must be a mysql:// URL that names a database",
  }),
  DATABASE_CA_CERT: optionalString.refine(passes(normalisePem), {
    message: "must be a PEM certificate",
  }),
});

export type DatabaseEnv = z.infer<typeof databaseEnvSchema>;

/** Turns a zod error into one line per bad key, e.g. `DATABASE_URL must be ...`. */
export function describeEnvError(error: z.ZodError): string {
  return error.issues.map((issue) => `${issue.path.join(".")} ${issue.message}`).join("; ");
}

/** Parses an env object (usually `process.env`) with any zod object schema. */
export function parseEnv<S extends z.ZodType>(
  schema: S,
  env: Record<string, string | undefined>,
): z.infer<S> {
  const result = schema.safeParse(env);
  if (!result.success) throw new Error(`Invalid environment: ${describeEnvError(result.error)}`);
  return result.data;
}
