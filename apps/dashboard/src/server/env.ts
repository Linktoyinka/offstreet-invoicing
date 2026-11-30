import "server-only";
import { parseEnv } from "@offstreet/db";
import { serverEnvSchema, type ServerEnv } from "./env-schema";

let cached: ServerEnv | undefined;

/** Validated settings. Throws with the names (never the values) of bad keys. */
export function getServerEnv(): ServerEnv {
  cached ??= parseEnv(serverEnvSchema, process.env);
  return cached;
}
