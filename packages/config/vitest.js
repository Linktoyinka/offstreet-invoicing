/**
 * Shared V8 coverage settings. Each package spreads this into its Vitest
 * config; `npm run coverage` prints a summary per package.
 */
export const coverage = {
  provider: "v8",
  reporter: ["text-summary", "json-summary"],
  include: ["src/**/*.{ts,tsx}"],
  exclude: ["src/**/*.test.{ts,tsx}", "src/**/index.ts", "src/testing/**"],
};
