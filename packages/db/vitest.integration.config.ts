import { defineConfig } from "vitest/config";
import { loadRootEnv } from "./src/env";

// Opt-in: `npm run test:integration -w @offstreet/db`. Reads DATABASE_URL
// from .env.local; every test skips itself when it is missing.
loadRootEnv();

export default defineConfig({
  test: {
    environment: "node",
    include: ["src/**/*.integration.test.ts"],
    testTimeout: 30_000,
    hookTimeout: 60_000,
  },
});
