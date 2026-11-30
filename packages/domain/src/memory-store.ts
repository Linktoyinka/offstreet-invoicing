import type { InvoicingReads, InvoicingWrites } from "./ports";
import {
  normaliseSearch,
  type PermitAmount,
  type PermitFilter,
  type PermitFilterOptions,
  type PermitPage,
  type PermitRow,
} from "./read-models";
import { buildSampleData, type SampleDataset } from "./sample-data";
import { addCalendarDays, calendarDayIn, startOfDayIn } from "./time";
import type { Invoice, InvoiceLine, Organisation, Permit } from "./types";

const emptyDataset = (): SampleDataset => ({
  organisations: [],
  departments: [],
  ledgerCodes: [],
  referenceCodes: [],
  events: [],
  permits: [],
});

const byNameThenSite = (a: Organisation, b: Organisation) =>
  a.name.localeCompare(b.name) || a.site.localeCompare(b.site);

/**
 * In-memory implementation of the storage ports. Unit tests use it, and the
 * dashboard falls back to it when no DATABASE_URL is configured, so the app
 * and CI run without a database. It must behave exactly like the MySQL
 * store; `describeReadsContract` runs the same tests against both.
 */
export class MemoryStore implements InvoicingReads, InvoicingWrites {
  readonly kind = "memory" as const;
  protected readonly data: SampleDataset;
  protected readonly invoices: Invoice[] = [];
  protected readonly invoiceLines: InvoiceLine[] = [];

  /** Starts from a copy of `data`, so tests can change it freely. */
  constructor(data: SampleDataset = emptyDataset()) {
    this.data = structuredClone(data);
  }

  /** A store loaded with the same sample data the MySQL seed script writes. */
  static withSampleData(): MemoryStore {
    return new MemoryStore(buildSampleData());
  }

  async ping(): Promise<void> {}

  async listOrganisations(): Promise<Organisation[]> {
    return [...this.data.organisations].sort(byNameThenSite);
  }

  async permitFilterOptions(organisationId: string): Promise<PermitFilterOptions> {
    const org = this.organisation(organisationId);
    const ledgerDepartment = new Map(this.data.ledgerCodes.map((l) => [l.id, l.departmentId]));
    const permits = this.data.permits.filter((p) => p.organisationId === organisationId);
    const starts = permits.map((p) => p.startsAt.getTime());

    return {
      departments: this.data.departments
        .filter((d) => d.organisationId === organisationId)
        .map(({ id, name, kind }) => ({ id, name, kind }))
        .sort((a, b) => a.name.localeCompare(b.name)),
      referenceCodes: this.data.referenceCodes
        .filter((r) => r.organisationId === organisationId)
        .map((r) => ({
          id: r.id,
          code: r.code,
          description: r.description,
          departmentId: ledgerDepartment.get(r.ledgerCodeId)!,
        }))
        .sort((a, b) => a.code.localeCompare(b.code)),
      firstDay: starts.length ? calendarDayIn(new Date(Math.min(...starts)), org.timezone) : null,
      lastDay: starts.length ? calendarDayIn(new Date(Math.max(...starts)), org.timezone) : null,
    };
  }

  async listPermits(filter: PermitFilter, page: number, pageSize: number): Promise<PermitPage> {
    const matching = this.filterPermits(filter);
    const start = (page - 1) * pageSize;
    return {
      rows: matching.slice(start, start + pageSize).map((p) => this.toRow(p)),
      total: matching.length,
      totalAmountCents: matching.reduce((sum, p) => sum + p.amountCents, 0),
      page,
      pageSize,
    };
  }

  async matchingPermits(filter: PermitFilter, limit: number): Promise<PermitAmount[]> {
    return this.filterPermits(filter)
      .slice(0, limit)
      .map(({ id, amountCents }) => ({ id, amountCents }));
  }

  // -------------------------------------------------------------------------

  protected organisation(id: string): Organisation {
    const org = this.data.organisations.find((o) => o.id === id);
    if (!org) throw new Error(`Unknown organisation ${id}`);
    return org;
  }

  /** Newest first; ties broken by id so paging is stable. */
  protected filterPermits(filter: PermitFilter): Permit[] {
    const org = this.data.organisations.find((o) => o.id === filter.organisationId);
    if (!org) return [];

    const references = new Map(this.data.referenceCodes.map((r) => [r.id, r]));
    const ledgers = new Map(this.data.ledgerCodes.map((l) => [l.id, l]));
    const fromMs = filter.from ? startOfDayIn(filter.from, org.timezone).getTime() : -Infinity;
    const toMs = filter.to ? startOfDayIn(addCalendarDays(filter.to, 1), org.timezone).getTime() : Infinity;
    const search = normaliseSearch(filter.search);

    return this.data.permits
      .filter((p) => {
        if (p.organisationId !== filter.organisationId) return false;
        const start = p.startsAt.getTime();
        if (start < fromMs || start >= toMs) return false;
        if (filter.referenceCodeId !== undefined && p.referenceCodeId !== filter.referenceCodeId)
          return false;
        if (filter.departmentId !== undefined) {
          const ledger = ledgers.get(references.get(p.referenceCodeId)!.ledgerCodeId)!;
          if (ledger.departmentId !== filter.departmentId) return false;
        }
        switch (filter.billing) {
          case "billable":
            if (p.status === "voided" || p.invoiceId !== null) return false;
            break;
          case "invoiced":
            if (p.invoiceId === null) return false;
            break;
          case "voided":
            if (p.status !== "voided") return false;
            break;
          case "all":
            break;
        }
        if (search) {
          const plate = p.plate.replace(/[\s-]+/g, "");
          if (!plate.startsWith(search) && p.confirmationNumber !== search) return false;
        }
        return true;
      })
      .sort((a, b) => b.startsAt.getTime() - a.startsAt.getTime() || b.id - a.id);
  }

  protected toRow(p: Permit): PermitRow {
    const reference = this.data.referenceCodes.find((r) => r.id === p.referenceCodeId)!;
    const ledger = this.data.ledgerCodes.find((l) => l.id === reference.ledgerCodeId)!;
    const department = this.data.departments.find((d) => d.id === ledger.departmentId)!;
    const event = p.eventId === null ? undefined : this.data.events.find((e) => e.id === p.eventId);
    const invoice = p.invoiceId === null ? undefined : this.invoices.find((i) => i.id === p.invoiceId);
    return {
      id: p.id,
      confirmationNumber: p.confirmationNumber,
      plate: p.plate,
      region: p.region,
      permitType: p.permitType,
      location: p.location,
      startsAt: p.startsAt,
      endsAt: p.endsAt,
      amountCents: p.amountCents,
      status: p.status,
      invoiceId: p.invoiceId,
      invoiceNumber: invoice?.number ?? null,
      referenceCode: reference.code,
      ledgerCode: ledger.code,
      departmentId: department.id,
      departmentName: department.name,
      eventName: event?.name ?? null,
    };
  }
}
