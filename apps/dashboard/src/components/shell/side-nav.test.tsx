// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { isActive } from "./nav-items";
import { SideNav } from "./side-nav";

afterEach(cleanup);

describe("SideNav", () => {
  it("lists every section in Offstreet's order", () => {
    render(<SideNav pathname="/invoices" />);
    const nav = screen.getByRole("navigation", { name: "Main" });
    const labels = within(nav)
      .getAllByRole("listitem")
      .map((item) => item.textContent?.replace("Coming later", "").trim());

    expect(labels).toEqual(["Permits", "Events", "Invoices", "Reports", "Settings"]);
  });

  it("links only the sections that exist and marks the current one", () => {
    render(<SideNav pathname="/invoices" />);
    const links = screen.getAllByRole("link");

    expect(links.map((l) => l.getAttribute("href"))).toEqual(["/permits", "/invoices", "/reports"]);
    expect(screen.getByRole("link", { name: "Invoices" })).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("link", { name: "Permits" })).not.toHaveAttribute("aria-current");
  });

  it("renders unbuilt sections as disabled text, not links", () => {
    render(<SideNav pathname="/invoices" />);

    for (const label of ["Events", "Settings"]) {
      expect(screen.queryByRole("link", { name: new RegExp(label) })).toBeNull();
      const item = screen.getByText(label).closest("[aria-disabled]");
      expect(item).toHaveAttribute("aria-disabled", "true");
      expect(item).toHaveAccessibleDescription("Coming later");
    }
  });

  it("calls onNavigate when a link is followed, so the mobile menu can close", async () => {
    const onNavigate = vi.fn();
    render(<SideNav pathname="/permits" onNavigate={onNavigate} />);

    await userEvent.click(screen.getByRole("link", { name: "Invoices" }));

    expect(onNavigate).toHaveBeenCalledOnce();
  });
});

describe("isActive", () => {
  it("matches the section and its child routes only", () => {
    expect(isActive("/invoices", "/invoices")).toBe(true);
    expect(isActive("/invoices", "/invoices/QVU-2026-0001")).toBe(true);
    expect(isActive("/invoices", "/invoices-archive")).toBe(false);
    expect(isActive("/invoices", "/permits")).toBe(false);
  });
});
