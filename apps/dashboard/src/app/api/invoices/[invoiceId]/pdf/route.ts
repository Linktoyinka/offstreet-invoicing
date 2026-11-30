import { renderInvoicePdf } from "@offstreet/api";
import { invoiceLabel } from "@offstreet/domain";
import { getStores } from "@/server/stores";

/**
 * GET /api/invoices/:id/pdf?organisation=qvu-main
 * Streams the invoice as a PDF. `download=1` asks the browser to save it.
 */
export async function GET(request: Request, { params }: { params: Promise<{ invoiceId: string }> }) {
  const { invoiceId } = await params;
  const url = new URL(request.url);
  const organisationId = url.searchParams.get("organisation");
  const id = Number(invoiceId);
  if (!organisationId || !Number.isInteger(id) || id <= 0) {
    return new Response("Missing or invalid organisation or invoice id", { status: 400 });
  }

  const detail = await (await getStores()).reads.getInvoice(organisationId, id);
  if (!detail) return new Response("Invoice not found", { status: 404 });

  const bytes = await renderInvoicePdf(detail);
  const filename = `${invoiceLabel(detail.invoice).replace(/\s+/g, "-")}.pdf`;
  return new Response(Buffer.from(bytes), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `${url.searchParams.get("download") ? "attachment" : "inline"}; filename="${filename}"`,
      "Cache-Control": "private, no-store",
      "X-Robots-Tag": "noindex",
    },
  });
}
