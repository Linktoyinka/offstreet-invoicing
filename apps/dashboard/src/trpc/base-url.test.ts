import { describe, expect, it } from "vitest";
import { getBaseUrl } from "./base-url";

describe("getBaseUrl (server side)", () => {
  it("uses the Vercel deployment URL when present", () => {
    expect(getBaseUrl({ VERCEL_URL: "offstreet-invoicing-git-develop.vercel.app" })).toBe(
      "https://offstreet-invoicing-git-develop.vercel.app",
    );
  });

  it("falls back to the local dev port", () => {
    expect(getBaseUrl({})).toBe("http://localhost:4610");
    expect(getBaseUrl({ PORT: "3001" })).toBe("http://localhost:3001");
  });
});
