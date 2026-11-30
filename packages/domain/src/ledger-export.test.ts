import { describe, expect, it } from "vitest";
import {
  allocateTax,
  assertExportRange,
  centsToDecimal,
  csvField,
  ledgerCsv,
  ledgerRows,
  type PostedInvoice,
} from "./ledger-export";

describe("centsToDecimal", () => {
  it("formats integer cents as plain decimals", () => {
    expect(centsToDecimal(0)).toBe("0.00");
    expect(centsToDecimal(5)).toBe("0.05");
    expect(centsToDecimal(123456)).toBe("1234.56");
    expect(centsToDecimal(-750)).toBe("-7.50");
    expect(() => centsToDecimal(1.5)).toThrow();
  });
});

describe("csvField", () => {
  it("quotes commas, quotes and line breaks, doubling quotes", () => {
    expect(csvField("Athletics")).toBe("Athletics");
    expect(csvField("Parking, Lot 3")).toBe('"Parking, Lot 3"');
    expect(csvField('The "A" lot')).toBe('"The ""A"" lot"');
    expect(csvField("two\nlines")).toBe('"two\nlines"');
  });

  it("defuses spreadsheet formulas", () => {
    expect(csvField("=HYPERLINK(1)")).toBe("'=HYPERLINK(1)");
    expect(csvField("+1")).toBe("'+1");
    expect(csvField("@SUM(A1)")).toBe("'@SUM(A1)");
    expect(csvField("-,x")).toBe(`"'-,x"`);
  });
});

describe("allocateTax", () => {
  it("splits GST across ledger codes and always adds back up", () => {
    expect(allocateTax(0, [100, 200])).toEqual([0, 0]);
    expect(allocateTax(63, [1250])).toEqual([63]);
    // 5% of 3 x $3.33 = 49.95 -> 50 on the invoice; shares 16.65 each -> 17, 17, 16
    expect(allocateTax(50, [333, 333, 333])).toEqual([17, 17, 16]);
    const shares = allocateTax(2850, [40000, 17000]);
    expect(shares.reduce((a, b) => a + b, 0)).toBe(2850);
    expect(shares).toEqual([2000, 850]);
  });
});

const invoices: PostedInvoice[] = [
  {
    id: 2,
    number: "QVU-2026-0002",
    issuedOn: "2026-09-16",
    departmentName: "Conference and Event Services",
    taxCents: 0,
    byLedger: [
      { ledgerCode: "1-30510-6140", netCents: 24000 },
      { ledgerCode: "1-30500-6140", netCents: 51500 },
    ],
  },
  {
    id: 7,
    number: "QVU-2026-0007",
    issuedOn: "2026-11-16",
    departmentName: "Prairie Robotics League",
    taxCents: 2000,
    byLedger: [{ ledgerCode: "2-90010-4410", netCents: 40000 }],
  },
  {
    id: 1,
    number: "QVU-2026-0001",
    issuedOn: "2026-09-16",
    departmentName: 'Athletics, "Coyotes"',
    taxCents: 0,
    byLedger: [{ ledgerCode: "1-20410-6120", netCents: 22200 }],
  },
];

describe("ledgerRows and ledgerCsv", () => {
  it("writes one row per invoice and ledger code, by date then number", () => {
    const rows = ledgerRows(invoices);
    expect(rows.map((r) => [r.invoiceNumber, r.ledgerCode, r.netCents, r.gstCents, r.totalCents])).toEqual([
      ["QVU-2026-0001", "1-20410-6120", 22200, 0, 22200],
      ["QVU-2026-0002", "1-30500-6140", 51500, 0, 51500],
      ["QVU-2026-0002", "1-30510-6140", 24000, 0, 24000],
      ["QVU-2026-0007", "2-90010-4410", 40000, 2000, 42000],
    ]);
  });

  it("produces RFC 4180 CSV with a header and CRLF endings", () => {
    const csv = ledgerCsv(ledgerRows(invoices));
    expect(csv.split("\r\n")).toEqual([
      "Ledger code,Department,Invoice number,Date,Net,GST,Total",
      '1-20410-6120,"Athletics, ""Coyotes""",QVU-2026-0001,2026-09-16,222.00,0.00,222.00',
      "1-30500-6140,Conference and Event Services,QVU-2026-0002,2026-09-16,515.00,0.00,515.00",
      "1-30510-6140,Conference and Event Services,QVU-2026-0002,2026-09-16,240.00,0.00,240.00",
      "2-90010-4410,Prairie Robotics League,QVU-2026-0007,2026-11-16,400.00,20.00,420.00",
      "",
    ]);
  });
});

describe("assertExportRange", () => {
  it("needs two real dates in order", () => {
    expect(() => assertExportRange("2026-10-01", "2026-10-31")).not.toThrow();
    expect(() => assertExportRange("2026-10-31", "2026-10-01")).toThrow(/on or before/);
    expect(() => assertExportRange("2026-02-30", "2026-03-01")).toThrow(/YYYY-MM-DD/);
  });
});
