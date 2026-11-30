import { formatCents, invoiceLabel, type InvoiceDetail } from "@offstreet/domain";
import { degrees, PDFDocument, rgb, StandardFonts, type PDFFont, type PDFPage } from "pdf-lib";

/*
 * Renders an invoice as a US Letter PDF with pdf-lib. Standard PDF fonts
 * keep the file small and need no font files on the server; Offstreet's
 * Mulish could be embedded later with fontkit.
 */

const PAGE = { width: 612, height: 792 };
const MARGIN = 48;
const GREEN = rgb(0 / 255, 133 / 255, 83 / 255); // #008553
const INK = rgb(15 / 255, 25 / 255, 33 / 255); // #0f1921
const MUTED = rgb(88 / 255, 100 / 255, 109 / 255); // #58646d
const RULE = rgb(229 / 255, 233 / 255, 238 / 255); // #e5e9ee

/** Standard fonts only cover WinAnsi; replace anything else rather than fail. */
function safe(text: string): string {
  return text.replace(/[^\x20-\x7E\xA0-\xFF\n]/g, "?");
}

function day(value: string): string {
  return new Intl.DateTimeFormat("en-CA", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(`${value}T00:00:00Z`));
}

/** Cuts text to fit `width`, adding an ellipsis when it had to cut. */
function fit(text: string, font: PDFFont, size: number, width: number): string {
  const clean = safe(text);
  if (font.widthOfTextAtSize(clean, size) <= width) return clean;
  let cut = clean;
  while (cut.length > 1 && font.widthOfTextAtSize(`${cut}...`, size) > width) cut = cut.slice(0, -1);
  return `${cut.trimEnd()}...`;
}

/** Splits text into lines that fit `width`, breaking at spaces (or anywhere for long words). */
function wrap(text: string, font: PDFFont, size: number, width: number): string[] {
  const words = safe(text).split(" ");
  const lines: string[] = [];
  let current = "";
  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (font.widthOfTextAtSize(candidate, size) <= width) {
      current = candidate;
      continue;
    }
    if (current) lines.push(current);
    current = word;
    while (font.widthOfTextAtSize(current, size) > width && current.length > 1) {
      let cut = current.length - 1;
      while (cut > 1 && font.widthOfTextAtSize(current.slice(0, cut), size) > width) cut--;
      lines.push(current.slice(0, cut));
      current = current.slice(cut);
    }
  }
  if (current) lines.push(current);
  return lines;
}

interface Fonts {
  regular: PDFFont;
  bold: PDFFont;
  mono: PDFFont;
}

const COLUMNS = [
  { key: "date", label: "Date", x: MARGIN, width: 70 },
  { key: "description", label: "Description", x: MARGIN + 74, width: 282 },
  { key: "ledger", label: "Ledger code", x: MARGIN + 360, width: 92 },
  { key: "amount", label: "Amount", x: PAGE.width - MARGIN - 60, width: 60, right: true },
] as const;

const ROW_HEIGHT = 16;

export async function renderInvoicePdf(detail: InvoiceDetail): Promise<Uint8Array> {
  const { invoice, organisation: org, department, lines } = detail;
  const doc = await PDFDocument.create();
  const fonts: Fonts = {
    regular: await doc.embedFont(StandardFonts.Helvetica),
    bold: await doc.embedFont(StandardFonts.HelveticaBold),
    mono: await doc.embedFont(StandardFonts.Courier),
  };
  const label = invoiceLabel(invoice);
  const money = (cents: number) => safe(formatCents(cents, org.currency));

  doc.setTitle(`Invoice ${label}`);
  doc.setAuthor(safe(org.name));
  doc.setSubject(safe(`Parking permits for ${department.name}`));
  doc.setProducer("Offstreet Invoicing");
  doc.setCreator("Offstreet Invoicing");

  const pages: PDFPage[] = [];
  const text = (
    page: PDFPage,
    value: string,
    x: number,
    y: number,
    font: PDFFont,
    size: number,
    color = INK,
  ) => page.drawText(safe(value), { x, y, font, size, color });
  const rightText = (
    page: PDFPage,
    value: string,
    right: number,
    y: number,
    font: PDFFont,
    size: number,
    color = INK,
  ) => text(page, value, right - font.widthOfTextAtSize(safe(value), size), y, font, size, color);

  function newPage(first: boolean): { page: PDFPage; y: number } {
    const page = doc.addPage([PAGE.width, PAGE.height]);
    pages.push(page);
    let y = PAGE.height - MARGIN;

    text(page, org.name, MARGIN, y - 14, fonts.bold, 15);
    text(page, org.site, MARGIN, y - 30, fonts.regular, 10, MUTED);
    rightText(page, "INVOICE", PAGE.width - MARGIN, y - 14, fonts.bold, 15, GREEN);
    rightText(page, label, PAGE.width - MARGIN, y - 30, fonts.mono, 11);
    y -= 44;
    page.drawRectangle({ x: MARGIN, y, width: PAGE.width - 2 * MARGIN, height: 2, color: GREEN });
    y -= 18;

    if (first) {
      const col = (PAGE.width - 2 * MARGIN) / 3;
      /** Draws a titled block, wrapping long rows; returns how many text lines it used. */
      const block = (x: number, title: string, rows: string[]) => {
        text(page, title, x, y, fonts.bold, 8, MUTED);
        let used = 0;
        rows.forEach((row, i) => {
          const font = i === 0 ? fonts.bold : fonts.regular;
          for (const part of wrap(row, font, 9.5, col - 14)) {
            text(page, part, x, y - 14 - used * 12.5, font, 9.5);
            used++;
          }
        });
        return used;
      };
      const heights = [
        block(MARGIN, "BILL TO", [
          department.name,
          `Attn: ${department.contactName}`,
          department.contactEmail,
          ...(department.kind === "external" ? ["External organiser"] : []),
        ]),
        block(MARGIN + col, "REMIT TO", org.remitTo.split("\n")),
        block(MARGIN + 2 * col, "DETAILS", [
          `Issued ${invoice.issuedOn ? day(invoice.issuedOn) : "when sent"}`,
          `Due ${invoice.dueOn ? day(invoice.dueOn) : `net ${org.paymentTermsDays} days`}`,
          `Service ${day(invoice.periodStart)} to ${day(invoice.periodEnd)}`,
          `Ledger code ${detail.ledgerCode ?? "per line"}`,
          ...(org.gstNumber && invoice.taxRateBps > 0 ? [`GST no. ${org.gstNumber}`] : []),
        ]),
      ];
      y -= 14 + Math.max(...heights) * 12.5 + 16;
    }

    // Table header
    page.drawRectangle({
      x: MARGIN,
      y: y - 5,
      width: PAGE.width - 2 * MARGIN,
      height: 18,
      color: rgb(0.96, 0.96, 0.96),
    });
    for (const c of COLUMNS) {
      if ("right" in c) rightText(page, c.label, c.x + c.width, y, fonts.bold, 8.5, MUTED);
      else text(page, c.label, c.x, y, fonts.bold, 8.5, MUTED);
    }
    y -= 20;
    return { page, y };
  }

  let { page, y } = newPage(true);
  const bottom = MARGIN + 40;

  for (const line of lines) {
    if (y < bottom) ({ page, y } = newPage(false));
    text(page, day(line.serviceDate), COLUMNS[0].x, y, fonts.regular, 8.5);
    text(
      page,
      fit(line.description, fonts.regular, 8.5, COLUMNS[1].width),
      COLUMNS[1].x,
      y,
      fonts.regular,
      8.5,
    );
    text(page, fit(line.ledgerCode, fonts.mono, 8.5, COLUMNS[2].width), COLUMNS[2].x, y, fonts.mono, 8.5);
    rightText(page, money(line.amountCents), COLUMNS[3].x + COLUMNS[3].width, y, fonts.mono, 8.5);
    page.drawLine({
      start: { x: MARGIN, y: y - 5 },
      end: { x: PAGE.width - MARGIN, y: y - 5 },
      thickness: 0.5,
      color: RULE,
    });
    y -= ROW_HEIGHT;
  }

  // Totals need about 90 points.
  if (y < bottom + 70) ({ page, y } = newPage(false));
  y -= 8;
  const right = PAGE.width - MARGIN;
  const totalRow = (labelText: string, value: string, bold = false) => {
    rightText(
      page,
      labelText,
      right - 110,
      y,
      bold ? fonts.bold : fonts.regular,
      bold ? 11 : 9.5,
      bold ? INK : MUTED,
    );
    rightText(page, value, right, y, fonts.mono, bold ? 11 : 9.5);
    y -= bold ? 20 : 15;
  };
  totalRow(`Subtotal (${lines.length} permit${lines.length === 1 ? "" : "s"})`, money(invoice.subtotalCents));
  totalRow(
    invoice.taxRateBps > 0 ? `GST ${invoice.taxRateBps / 100}%` : "GST (internal, not charged)",
    money(invoice.taxCents),
  );
  page.drawLine({
    start: { x: right - 230, y: y + 9 },
    end: { x: right, y: y + 9 },
    thickness: 1,
    color: INK,
  });
  y -= 4;
  totalRow("Total due", money(invoice.totalCents), true);

  const note =
    department.kind === "internal"
      ? "Internal charge: settled by journal entry against the ledger code above unless disputed by the due date."
      : "Please quote the invoice number with your payment.";
  text(page, note, MARGIN, y - 6, fonts.regular, 8.5, MUTED);

  const stamp = invoice.status === "draft" ? "DRAFT" : invoice.status === "void" ? "VOID" : null;
  pages.forEach((p, i) => {
    rightText(
      p,
      `Page ${i + 1} of ${pages.length}`,
      PAGE.width - MARGIN,
      MARGIN - 20,
      fonts.regular,
      8,
      MUTED,
    );
    text(p, "Offstreet Invoicing concept. Sample data.", MARGIN, MARGIN - 20, fonts.regular, 8, MUTED);
    if (stamp) {
      p.drawText(stamp, {
        x: 150,
        y: 260,
        size: 110,
        font: fonts.bold,
        color: rgb(0.85, 0.85, 0.85),
        rotate: degrees(35),
        opacity: 0.45,
      });
    }
  });

  return doc.save();
}
