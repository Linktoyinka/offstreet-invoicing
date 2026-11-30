import { InvoicingError } from "./invoicing";
import { isCalendarDay } from "./time";

/**
 * General-ledger export: one row per invoice, ledger code and department,
 * for invoices posted (sent) or paid in a date range. Voids and drafts are
 * never posted.
 */

/** A posted invoice with its net amount per ledger code, as the stores return it. */
export interface PostedInvoice {
  id: number;
  number: string;
  issuedOn: string;
  departmentName: string;
  taxCents: number;
  /** Net (pre-tax) cents per ledger code, from the invoice lines. */
  byLedger: { ledgerCode: string; netCents: number }[];
}

export interface LedgerRow {
  ledgerCode: string;
  department: string;
  invoiceNumber: string;
  date: string;
  netCents: number;
  gstCents: number;
  totalCents: number;
}

/**
 * Splits an invoice's GST across its ledger codes in proportion to their
 * net amounts. Tax was rounded once on the invoice subtotal, so the shares
 * are rounded down and the leftover cents go to the largest remainders:
 * the rows always add back up to the invoice's GST exactly.
 */
export function allocateTax(taxCents: number, nets: readonly number[]): number[] {
  const subtotal = nets.reduce((sum, n) => sum + n, 0);
  if (taxCents === 0 || subtotal === 0) return nets.map(() => 0);
  const exact = nets.map((n) => (taxCents * n) / subtotal);
  const shares = exact.map(Math.floor);
  let left = taxCents - shares.reduce((sum, n) => sum + n, 0);
  const order = exact
    .map((value, i) => ({ i, rest: value - Math.floor(value) }))
    .sort((a, b) => b.rest - a.rest || a.i - b.i);
  for (const { i } of order) {
    if (left <= 0) break;
    shares[i]!++;
    left--;
  }
  return shares;
}

export function ledgerRows(invoices: readonly PostedInvoice[]): LedgerRow[] {
  const rows: LedgerRow[] = [];
  const sorted = [...invoices].sort(
    (a, b) => a.issuedOn.localeCompare(b.issuedOn) || a.number.localeCompare(b.number),
  );
  for (const invoice of sorted) {
    const lines = [...invoice.byLedger].sort((a, b) => a.ledgerCode.localeCompare(b.ledgerCode));
    const gst = allocateTax(
      invoice.taxCents,
      lines.map((l) => l.netCents),
    );
    lines.forEach((line, i) =>
      rows.push({
        ledgerCode: line.ledgerCode,
        department: invoice.departmentName,
        invoiceNumber: invoice.number,
        date: invoice.issuedOn,
        netCents: line.netCents,
        gstCents: gst[i]!,
        totalCents: line.netCents + gst[i]!,
      }),
    );
  }
  return rows;
}

/** "1234.56": plain decimal from integer cents, no symbol or grouping, for import into a GL. */
export function centsToDecimal(cents: number): string {
  if (!Number.isInteger(cents)) throw new Error(`Not whole cents: ${cents}`);
  const sign = cents < 0 ? "-" : "";
  const abs = Math.abs(cents);
  return `${sign}${Math.floor(abs / 100)}.${String(abs % 100).padStart(2, "0")}`;
}

/**
 * RFC 4180 field: quoted when it holds a comma, quote or line break, with
 * quotes doubled. Text that a spreadsheet would run as a formula (starting
 * with = + - @, tab or carriage return) is prefixed with an apostrophe.
 */
export function csvField(value: string): string {
  const guarded = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return /[",\r\n]/.test(guarded) ? `"${guarded.replace(/"/g, '""')}"` : guarded;
}

export const LEDGER_HEADER = ["Ledger code", "Department", "Invoice number", "Date", "Net", "GST", "Total"];

/** The CSV file, CRLF line endings, header first. Amounts are not formula-guarded: they are numbers. */
export function ledgerCsv(rows: readonly LedgerRow[]): string {
  const lines = [LEDGER_HEADER.map(csvField).join(",")];
  for (const r of rows) {
    lines.push(
      [
        csvField(r.ledgerCode),
        csvField(r.department),
        csvField(r.invoiceNumber),
        r.date,
        centsToDecimal(r.netCents),
        centsToDecimal(r.gstCents),
        centsToDecimal(r.totalCents),
      ].join(","),
    );
  }
  return `${lines.join("\r\n")}\r\n`;
}

export function assertExportRange(from: string, to: string): void {
  if (!isCalendarDay(from) || !isCalendarDay(to)) {
    throw new InvoicingError("invalid_input", "Use dates as YYYY-MM-DD.");
  }
  if (from > to)
    throw new InvoicingError("invalid_input", "The start date must be on or before the end date.");
}
