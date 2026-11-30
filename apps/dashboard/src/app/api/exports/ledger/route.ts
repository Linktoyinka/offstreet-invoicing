import { buildLedgerExport } from "@offstreet/api";
import { InvoicingError } from "@offstreet/domain";
import { getStores } from "@/server/stores";

/**
 * GET /api/exports/ledger?organisation=qvu-main&from=2026-10-01&to=2026-10-31
 * The GL export as a CSV download: invoices sent or paid with an issue date
 * in the range, one row per invoice, ledger code and department.
 */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const organisation = url.searchParams.get("organisation") ?? "";
  const from = url.searchParams.get("from") ?? "";
  const to = url.searchParams.get("to") ?? "";

  try {
    const { reads } = await getStores();
    const { csv, filename } = await buildLedgerExport(reads, organisation, from, to);
    return new Response(csv, {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="${filename}"`,
        "Cache-Control": "private, no-store",
      },
    });
  } catch (error) {
    if (error instanceof InvoicingError) {
      return new Response(error.message, { status: error.code === "invoice_not_found" ? 404 : 400 });
    }
    throw error;
  }
}
