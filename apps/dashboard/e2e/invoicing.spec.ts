import { expect, test, type Page } from "@playwright/test";

/*
 * The four invoicing flows, end to end in a real browser against the
 * in-memory sample data (including its invoicing history). Dates are always
 * given explicitly, so the tests do not depend on today's date.
 */

async function apiHealth(page: Page) {
  const res = await page.request.get("/api/trpc/health");
  const body = (await res.json()) as { result: { data: { json: { dependencies: { database: string } } } } };
  return body.result.data.json.dependencies.database;
}

test.beforeEach(async ({ page }) => {
  // Guard: these tests must never run against a real database.
  expect(await apiHealth(page)).toBe("memory");
});

test("filter permits, select them and draft an invoice", async ({ page }) => {
  await page.goto("/permits?period=custom&from=2026-10-01&to=2026-10-31");
  await page.getByLabel("Department").selectOption({ label: "Athletics" });
  await expect(page).toHaveURL(/department=/);
  await expect(page.getByText(/^\d+ permits$/)).toBeVisible();

  await page.getByLabel("Reference code").selectOption({ label: "ATH-RECRUIT: Recruit and family visits" });
  const summary = page.locator("p[aria-live=polite]").first();
  await expect(summary).toContainText("permits");
  const count = Number((await summary.locator("span.font-bold").textContent())!.split(" ")[0]);
  expect(count).toBeGreaterThan(5);

  await page.getByLabel("Select every billable permit on this page").check();
  const selectAll = page.getByRole("button", { name: /Select all .* matching permits/ });
  if (await selectAll.isVisible()) await selectAll.click();
  await expect(page.getByRole("region", { name: "Selected permits" })).toContainText(
    `${count} permits selected`,
  );

  await page.getByRole("button", { name: "Draft invoices" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByText("Athletics")).toBeVisible();
  await expect(dialog.getByRole("cell", { name: String(count), exact: true })).toBeVisible();
  await dialog.getByRole("button", { name: "Create 1 draft invoice" }).click();

  await expect(page).toHaveURL(/\/invoices\/\d+$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(/^Draft \d+$/);
  await expect(page.getByText("Gets its number when sent")).toBeVisible();
  await expect(page.getByRole("button", { name: /^Remove / })).toHaveCount(count);

  // The permits are now billed, so they leave the "To bill" list.
  await page.goto("/permits?period=custom&from=2026-10-01&to=2026-10-31");
  await page.getByLabel("Department").selectOption({ label: "Athletics" });
  await page.getByLabel("Reference code").selectOption({ label: "ATH-RECRUIT: Recruit and family visits" });
  await expect(page.getByText("No permits match these filters.")).toBeVisible();
});

test("send an invoice, then view its PDF", async ({ page }) => {
  // Draft October's Faculty of Engineering visitors.
  await page.goto("/permits?period=custom&from=2026-10-01&to=2026-10-31");
  await page.getByLabel("Department").selectOption({ label: "Faculty of Engineering and Applied Science" });
  await expect(page).toHaveURL(/department=/);
  await page.getByLabel("Select every billable permit on this page").check();
  await page.getByRole("button", { name: "Draft invoices" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Create 1 draft invoice" }).click();
  await expect(page).toHaveURL(/\/invoices\/\d+$/);

  await page.getByRole("button", { name: "Send invoice" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByLabel("Send to")).toHaveValue("engg.admin@qvu.example.ca");
  await expect(dialog).toContainText("journal entry");
  await dialog.getByRole("button", { name: "Send invoice" }).click();

  // History used QVU-2026-0001 to 0007; this is the next number.
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(/^QVU-2026-\d{4}$/);
  await expect(page.locator("h1 + p")).toContainText(/^Sent · Issued/);
  await expect(page.getByRole("button", { name: "Mark paid" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Email" })).toBeVisible();

  const pdfHref = await page.getByRole("link", { name: "PDF", exact: true }).getAttribute("href");
  const pdf = await page.request.get(pdfHref!);
  expect(pdf.status()).toBe(200);
  expect(pdf.headers()["content-type"]).toBe("application/pdf");
  const bytes = await pdf.body();
  expect(bytes.subarray(0, 5).toString()).toBe("%PDF-");
  expect(bytes.length).toBeGreaterThan(2_000);
});

test("mark an overdue invoice paid, then check the aging report", async ({ page }) => {
  await page.goto("/reports?asOf=2026-11-30");
  const overdue = page.getByRole("region", { name: /Open amounts by department/ });
  await expect(overdue.getByRole("rowheader", { name: /Facilities Management/ })).toBeVisible();
  await expect(page.getByRole("link", { name: "QVU-2026-0004" })).toBeVisible();

  await page.getByRole("link", { name: "QVU-2026-0004" }).click();
  await expect(page.getByText("Overdue", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Mark paid" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Paid on").fill("2026-11-20");
  await dialog.getByLabel("Journal entry number").fill("JE-2026-04711");
  await dialog.getByRole("button", { name: "Mark paid" }).click();
  await expect(page.getByText(/Paid Nov 20, 2026, ref\. JE-2026-04711/)).toBeVisible();

  await page.goto("/reports?asOf=2026-11-30");
  await expect(page.getByRole("link", { name: "QVU-2026-0002" })).toBeVisible();
  await expect(page.getByRole("link", { name: "QVU-2026-0004" })).toHaveCount(0);
  await expect(overdue.getByRole("rowheader", { name: /Facilities Management/ })).toHaveCount(0);
});

test("download the ledger export", async ({ page }) => {
  await page.goto("/invoices");
  await page.getByRole("button", { name: "Export to ledger" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Issued from").fill("2026-09-01");
  await dialog.getByLabel("To", { exact: true }).fill("2026-09-30");
  await expect(dialog).toContainText("2 invoices in 3 ledger rows");

  const [download] = await Promise.all([
    page.waitForEvent("download"),
    dialog.getByRole("link", { name: "Download CSV" }).click(),
  ]);
  expect(download.suggestedFilename()).toBe("QVU-ledger-2026-09-01-to-2026-09-30.csv");
  const csv = await (
    await download.createReadStream()
  )
    .toArray()
    .then((chunks) => Buffer.concat(chunks).toString());
  const lines = csv.trimEnd().split("\r\n");
  expect(lines[0]).toBe("Ledger code,Department,Invoice number,Date,Net,GST,Total");
  expect(lines.slice(1).map((l) => l.split(",").slice(0, 3).join(","))).toEqual([
    "1-20410-6120,Athletics,QVU-2026-0001",
    "1-30500-6140,Conference and Event Services,QVU-2026-0002",
    "1-30510-6140,Conference and Event Services,QVU-2026-0002",
  ]);
});
