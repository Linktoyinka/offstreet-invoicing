import { coverage } from "@offstreet/config/vitest";
import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    include: ["src/**/*.test.ts"],
    coverage,
    exclude: ["src/**/*.integration.test.ts"],
  },
});
