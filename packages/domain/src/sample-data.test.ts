import { describe, expect, it } from "vitest";
import { SAMPLE_AS_OF, buildSampleData } from "./sample-data";

const data = buildSampleData();

describe("sample data", () => {
  it("is deterministic", () => {
    const again = buildSampleData();
    expect(again.permits.map((p) => p.confirmationNumber)).toEqual(
      data.permits.map((p) => p.confirmationNumber),
    );
    expect(again.permits.reduce((sum, p) => sum + p.amountCents, 0)).toBe(
      data.permits.reduce((sum, p) => sum + p.amountCents, 0),
    );
  });

  it("covers three organisations with a realistic volume of permits", () => {
    const perOrg = Object.groupBy(data.permits, (p) => p.organisationId);
    expect(Object.keys(perOrg).sort()).toEqual(["qvu-main", "qvu-mj", "wrh"]);
    expect(perOrg["qvu-main"]!.length).toBeGreaterThan(700);
    expect(perOrg["qvu-mj"]!.length).toBeGreaterThan(80);
    expect(perOrg["wrh"]!.length).toBeGreaterThan(150);
  });

  it("keeps ids, confirmation numbers and references consistent", () => {
    const unique = (values: unknown[]) => new Set(values).size === values.length;
    expect(unique(data.permits.map((p) => p.id))).toBe(true);
    expect(unique(data.permits.map((p) => p.confirmationNumber))).toBe(true);

    const references = new Map(data.referenceCodes.map((r) => [r.id, r]));
    const ledgers = new Map(data.ledgerCodes.map((l) => [l.id, l]));
    const departments = new Map(data.departments.map((d) => [d.id, d]));
    for (const permit of data.permits) {
      const reference = references.get(permit.referenceCodeId);
      expect(reference?.organisationId).toBe(permit.organisationId);
      const ledger = ledgers.get(reference!.ledgerCodeId);
      expect(departments.get(ledger!.departmentId)?.organisationId).toBe(permit.organisationId);
    }
  });

  it("uses whole cents, sane time ranges and statuses that match the as-of date", () => {
    for (const permit of data.permits) {
      expect(Number.isInteger(permit.amountCents) && permit.amountCents > 0).toBe(true);
      expect(permit.endsAt.getTime()).toBeGreaterThan(permit.startsAt.getTime());
      if (permit.status === "active") expect(permit.endsAt.getTime()).toBeGreaterThan(SAMPLE_AS_OF.getTime());
      if (permit.status === "expired")
        expect(permit.endsAt.getTime()).toBeLessThanOrEqual(SAMPLE_AS_OF.getTime());
      expect(permit.invoiceId).toBeNull();
    }
    const voided = data.permits.filter((p) => p.status === "voided").length;
    expect(voided).toBeGreaterThan(0);
    expect(voided / data.permits.length).toBeLessThan(0.06);
  });

  it("issues event permits only within their event's days", () => {
    const events = new Map(data.events.map((e) => [e.id, e]));
    for (const permit of data.permits.filter((p) => p.eventId !== null)) {
      const event = events.get(permit.eventId!)!;
      expect(permit.startsAt.getTime()).toBeGreaterThanOrEqual(event.startsAt.getTime() - 2 * 3_600_000);
      expect(permit.endsAt.getTime()).toBeLessThanOrEqual(event.endsAt.getTime());
    }
  });
});
