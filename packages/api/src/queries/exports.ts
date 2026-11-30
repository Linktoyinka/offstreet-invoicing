import {
  assertExportRange,
  InvoicingError,
  ledgerCsv,
  ledgerRows,
  type InvoicingReads,
  type LedgerRow,
} from "@offstreet/domain";
import { z } from "zod";
import { queryProcedure, router } from "../trpc";

export interface LedgerExport {
  filename: string;
  csv: string;
  rows: LedgerRow[];
}

/**
 * The GL export for an organisation and issue-date range. Shared by the
 * download route (which streams `csv`) and the preview query.
 */
export async function buildLedgerExport(
  reads: InvoicingReads,
  organisationId: string,
  from: string,
  to: string,
): Promise<LedgerExport> {
  assertExportRange(from, to);
  const orgs = await reads.listOrganisations();
  const org = orgs.find((o) => o.id === organisationId);
  if (!org) throw new InvoicingError("invoice_not_found", "Organisation not found.");

  const rows = ledgerRows(await reads.listPostedInvoices(org.id, from, to));
  return {
    filename: `${org.invoicePrefix}-ledger-${from}-to-${to}.csv`,
    csv: ledgerCsv(rows),
    rows,
  };
}

export const exportQueries = router({
  /** Row count and totals for the export dialog, before downloading. */
  ledgerPreview: queryProcedure
    .input(z.object({ organisationId: z.string().min(1).max(32), from: z.string(), to: z.string() }))
    .query(async ({ ctx, input }) => {
      const { rows, filename } = await buildLedgerExport(
        ctx.reads,
        input.organisationId,
        input.from,
        input.to,
      );
      return {
        filename,
        rowCount: rows.length,
        invoiceCount: new Set(rows.map((r) => r.invoiceNumber)).size,
        netCents: rows.reduce((sum, r) => sum + r.netCents, 0),
        gstCents: rows.reduce((sum, r) => sum + r.gstCents, 0),
        totalCents: rows.reduce((sum, r) => sum + r.totalCents, 0),
      };
    }),
});
