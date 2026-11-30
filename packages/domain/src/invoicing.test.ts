import { describe, expect, it } from "vitest";
import { assertDraftableSelection, lineDescription, planDrafts, type DraftablePermit } from "./invoicing";
import type { Department, LedgerCode, Organisation, Permit } from "./types";

const org: Organisation = {
  id: "org",
  name: "Test University",
  site: "Main",
  invoicePrefix: "TU",
  timezone: "America/Regina",
  currency: "CAD",
  paymentTermsDays: 30,
  gstNumber: null,
  remitTo: "",
};

const athletics: Department = {
  id: 1,
  organisationId: "org",
  name: "Athletics",
  kind: "internal",
  contactName: "",
  contactEmail: "",
};
const club: Department = { ...athletics, id: 2, name: "Volleyball Club", kind: "external" };
const opsLedger: LedgerCode = {
  id: 10,
  organisationId: "org",
  departmentId: 1,
  code: "1-100",
  description: "",
};
const eventLedger: LedgerCode = { ...opsLedger, id: 11, code: "1-200" };
const clubLedger: LedgerCode = { ...opsLedger, id: 12, departmentId: 2, code: "2-900" };

let nextId = 1;
function permit(
  ledger: LedgerCode,
  department: Department,
  startsAt: string,
  amountCents: number,
): DraftablePermit {
  const p: Permit = {
    id: nextId++,
    organisationId: "org",
    confirmationNumber: `QV00000${nextId}`,
    plate: "640 CBK",
    region: "SK",
    permitType: "daily_visitor",
    location: "Lot 3",
    referenceCodeId: 1,
    eventId: null,
    startsAt: new Date(startsAt),
    endsAt: new Date(startsAt),
    amountCents,
    status: "expired",
    invoiceId: null,
  };
  return { permit: p, referenceCode: "REF", ledger, department, eventName: null };
}

describe("planDrafts", () => {
  const permits = [
    permit(eventLedger, athletics, "2026-10-20T18:00:00Z", 1000),
    permit(opsLedger, athletics, "2026-10-02T15:00:00Z", 1200),
    // 03:00 UTC on 1 Nov is still 31 Oct in Regina.
    permit(opsLedger, athletics, "2026-11-01T03:00:00Z", 1200),
    permit(clubLedger, club, "2026-10-17T15:00:00Z", 1250),
  ];

  it("makes one invoice per department, ordered by name, lines by date", () => {
    const plans = planDrafts(org, permits, "department");
    expect(plans.map((p) => p.departmentName)).toEqual(["Athletics", "Volleyball Club"]);

    const [athleticsPlan] = plans;
    expect(athleticsPlan!.lines.map((l) => l.serviceDate)).toEqual([
      "2026-10-02",
      "2026-10-20",
      "2026-10-31",
    ]);
    expect(athleticsPlan).toMatchObject({
      periodStart: "2026-10-02",
      periodEnd: "2026-10-31",
      ledgerCodeId: null,
      ledgerCode: null,
      subtotalCents: 3400,
      taxCents: 0,
      totalCents: 3400,
    });
  });

  it("makes one invoice per ledger code when asked", () => {
    const plans = planDrafts(org, permits, "ledger_code");
    expect(plans.map((p) => [p.departmentName, p.ledgerCode, p.lines.length])).toEqual([
      ["Athletics", "1-100", 2],
      ["Athletics", "1-200", 1],
      ["Volleyball Club", "2-900", 1],
    ]);
    expect(plans[0]!.ledgerCodeId).toBe(10);
  });

  it("charges 5% GST to external organisers only", () => {
    const club = planDrafts(org, permits, "department")[1]!;
    expect(club).toMatchObject({ taxRateBps: 500, subtotalCents: 1250, taxCents: 63, totalCents: 1313 });
  });
});

describe("lineDescription", () => {
  it("names the event when there is one, otherwise the permit type", () => {
    const p = permit(opsLedger, athletics, "2026-10-02T15:00:00Z", 1200);
    expect(lineDescription(p)).toBe(
      `Daily visitor permit, 640 CBK (SK), Lot 3, conf. ${p.permit.confirmationNumber}`,
    );
    expect(lineDescription({ ...p, eventName: "Fall Open House" })).toMatch(/^Fall Open House, 640 CBK/);
  });
});

describe("assertDraftableSelection", () => {
  it("de-duplicates and rejects empty or oversized selections", () => {
    expect(assertDraftableSelection([3, 3, 1])).toEqual([3, 1]);
    expect(() => assertDraftableSelection([])).toThrow(/Select at least one/);
    expect(() => assertDraftableSelection(Array.from({ length: 2001 }, (_, i) => i + 1))).toThrow(
      /at most 2,000/,
    );
  });
});
