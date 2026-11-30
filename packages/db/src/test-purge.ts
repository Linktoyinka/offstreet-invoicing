import { and, eq, inArray, like, sql } from "drizzle-orm";
import type { Database } from "./client";
import { invoiceNumberSequences, invoices, organisations, permits } from "./schema";

/**
 * Test-only cleanup for the opt-in integration tests, which run against a
 * shared demo database. Deletes invoices a test issued and rewinds the
 * number counter to just after the highest number still in use, so the
 * demo sequence keeps no gaps. The application never deletes issued
 * invoices; nothing outside tests imports this.
 */
export async function purgeIssuedInvoicesForTests(
  db: Database,
  organisationId: string,
  invoiceIds: number[],
): Promise<void> {
  if (invoiceIds.length === 0) return;
  await db.transaction(async (tx) => {
    const [org] = await tx
      .select({ prefix: organisations.invoicePrefix })
      .from(organisations)
      .where(eq(organisations.id, organisationId));
    await tx.update(permits).set({ invoiceId: null }).where(inArray(permits.invoiceId, invoiceIds));
    await tx.delete(invoices).where(inArray(invoices.id, invoiceIds));

    const years = await tx
      .select({ year: invoiceNumberSequences.year })
      .from(invoiceNumberSequences)
      .where(eq(invoiceNumberSequences.organisationId, organisationId));
    for (const { year } of years) {
      const [row] = await tx
        .select({
          highest: sql<number | null>`max(cast(substring_index(${invoices.number}, '-', -1) as unsigned))`,
        })
        .from(invoices)
        .where(
          and(eq(invoices.organisationId, organisationId), like(invoices.number, `${org!.prefix}-${year}-%`)),
        );
      await tx
        .update(invoiceNumberSequences)
        .set({ nextValue: Number(row?.highest ?? 0) + 1 })
        .where(
          and(
            eq(invoiceNumberSequences.organisationId, organisationId),
            eq(invoiceNumberSequences.year, year),
          ),
        );
    }
  });
}
