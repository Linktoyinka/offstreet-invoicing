import {
  addCalendarDays,
  calendarDayIn,
  normaliseSearch,
  startOfDayIn,
  type DraftInvoicesCommand,
  type DraftLineCommand,
  type DraftPreview,
  type InvoiceCommand,
  type MarkPaidCommand,
  type SendInvoiceCommand,
  type VoidInvoiceCommand,
  type InvoiceDetail,
  type InvoiceFilter,
  type InvoiceGrouping,
  type InvoicePage,
  type InvoicingReads,
  type InvoicingWrites,
  type OpenInvoice,
  type Organisation,
  type PermitAmount,
  type PermitFilter,
  type PermitFilterOptions,
  type PermitPage,
  type PermitRow,
  type PostedInvoice,
  type RecordCardPaymentCommand,
} from "@offstreet/domain";
import {
  and,
  asc,
  count,
  desc,
  eq,
  gte,
  isNotNull,
  isNull,
  lt,
  max,
  min,
  ne,
  or,
  sql,
  sum,
  type SQL,
} from "drizzle-orm";
import { ping, type Database } from "./client";
import * as invoicing from "./mysql-invoicing";
import { departments, events, invoices, ledgerCodes, organisations, permits, referenceCodes } from "./schema";

/**
 * MySQL implementation of the storage ports. Reads and writes share a pool
 * but reach the API through separate interfaces. Behaviour is pinned to the
 * in-memory store by the shared reads contract (integration test).
 */
export class MysqlStore implements InvoicingReads, InvoicingWrites {
  readonly kind = "mysql" as const;

  constructor(private readonly db: Database) {}

  ping(): Promise<void> {
    return ping(this.db);
  }

  async listOrganisations(): Promise<Organisation[]> {
    return this.db
      .select({
        id: organisations.id,
        name: organisations.name,
        site: organisations.site,
        invoicePrefix: organisations.invoicePrefix,
        timezone: organisations.timezone,
        currency: organisations.currency,
        paymentTermsDays: organisations.paymentTermsDays,
        gstNumber: organisations.gstNumber,
        remitTo: organisations.remitTo,
      })
      .from(organisations)
      .orderBy(asc(organisations.name), asc(organisations.site));
  }

  async permitFilterOptions(organisationId: string): Promise<PermitFilterOptions> {
    const timezone = await this.timezoneOf(organisationId);

    const [departmentRows, referenceRows, spans] = await Promise.all([
      this.db
        .select({ id: departments.id, name: departments.name, kind: departments.kind })
        .from(departments)
        .where(eq(departments.organisationId, organisationId))
        .orderBy(asc(departments.name)),
      this.db
        .select({
          id: referenceCodes.id,
          code: referenceCodes.code,
          description: referenceCodes.description,
          departmentId: ledgerCodes.departmentId,
        })
        .from(referenceCodes)
        .innerJoin(ledgerCodes, eq(ledgerCodes.id, referenceCodes.ledgerCodeId))
        .where(eq(referenceCodes.organisationId, organisationId))
        .orderBy(asc(referenceCodes.code)),
      this.db
        .select({ first: min(permits.startsAt), last: max(permits.startsAt) })
        .from(permits)
        .where(eq(permits.organisationId, organisationId)),
    ]);
    const span = spans[0];

    return {
      departments: departmentRows,
      referenceCodes: referenceRows,
      firstDay: span?.first && timezone ? calendarDayIn(span.first, timezone) : null,
      lastDay: span?.last && timezone ? calendarDayIn(span.last, timezone) : null,
    };
  }

  async listPermits(filter: PermitFilter, page: number, pageSize: number): Promise<PermitPage> {
    const where = await this.permitWhere(filter);
    if (!where) return { rows: [], total: 0, totalAmountCents: 0, page, pageSize };

    const [rows, totals] = await Promise.all([
      this.db
        .select({
          id: permits.id,
          confirmationNumber: permits.confirmationNumber,
          plate: permits.plate,
          region: permits.region,
          permitType: permits.permitType,
          location: permits.location,
          startsAt: permits.startsAt,
          endsAt: permits.endsAt,
          amountCents: permits.amountCents,
          status: permits.status,
          invoiceId: permits.invoiceId,
          invoiceNumber: sql<
            string | null
          >`case when ${invoices.id} is null then null else coalesce(${invoices.number}, concat('Draft ', ${invoices.id})) end`,
          referenceCode: referenceCodes.code,
          ledgerCode: ledgerCodes.code,
          departmentId: departments.id,
          departmentName: departments.name,
          eventName: events.name,
        })
        .from(permits)
        .innerJoin(referenceCodes, eq(referenceCodes.id, permits.referenceCodeId))
        .innerJoin(ledgerCodes, eq(ledgerCodes.id, referenceCodes.ledgerCodeId))
        .innerJoin(departments, eq(departments.id, ledgerCodes.departmentId))
        .leftJoin(events, eq(events.id, permits.eventId))
        .leftJoin(invoices, eq(invoices.id, permits.invoiceId))
        .where(where)
        .orderBy(desc(permits.startsAt), desc(permits.id))
        .limit(pageSize)
        .offset((page - 1) * pageSize),
      this.db
        .select({ total: count(), amount: sum(permits.amountCents) })
        .from(permits)
        .innerJoin(referenceCodes, eq(referenceCodes.id, permits.referenceCodeId))
        .innerJoin(ledgerCodes, eq(ledgerCodes.id, referenceCodes.ledgerCodeId))
        .where(where),
    ]);

    return {
      rows: rows satisfies PermitRow[],
      total: totals[0]?.total ?? 0,
      // SUM() comes back as a DECIMAL string from mysql2.
      totalAmountCents: Number(totals[0]?.amount ?? 0),
      page,
      pageSize,
    };
  }

  async matchingPermits(filter: PermitFilter, limit: number): Promise<PermitAmount[]> {
    const where = await this.permitWhere(filter);
    if (!where) return [];
    return this.db
      .select({ id: permits.id, amountCents: permits.amountCents })
      .from(permits)
      .innerJoin(referenceCodes, eq(referenceCodes.id, permits.referenceCodeId))
      .innerJoin(ledgerCodes, eq(ledgerCodes.id, referenceCodes.ledgerCodeId))
      .where(where)
      .orderBy(desc(permits.startsAt), desc(permits.id))
      .limit(limit);
  }

  previewDrafts(
    organisationId: string,
    permitIds: readonly number[],
    groupBy: InvoiceGrouping,
  ): Promise<DraftPreview> {
    return invoicing.previewDrafts(this.db, organisationId, permitIds, groupBy);
  }

  listInvoices(filter: InvoiceFilter, page: number, pageSize: number): Promise<InvoicePage> {
    return invoicing.listInvoices(this.db, filter, page, pageSize);
  }

  getInvoice(organisationId: string, invoiceId: number): Promise<InvoiceDetail | null> {
    return invoicing.getInvoice(this.db, organisationId, invoiceId);
  }

  listOpenInvoices(organisationId: string): Promise<OpenInvoice[]> {
    return invoicing.listOpenInvoices(this.db, organisationId);
  }

  listPostedInvoices(organisationId: string, from: string, to: string): Promise<PostedInvoice[]> {
    return invoicing.listPostedInvoices(this.db, organisationId, from, to);
  }

  getInvoiceByPayToken(payToken: string): Promise<InvoiceDetail | null> {
    return invoicing.getInvoiceByPayToken(this.db, payToken);
  }

  recordCardPayment(
    command: RecordCardPaymentCommand,
  ): Promise<{ invoiceId: number; outcome: "paid" | "already_paid" }> {
    return invoicing.recordCardPayment(this.db, command);
  }

  // ----------------------------------------------------------------- writes

  draftInvoices(command: DraftInvoicesCommand): Promise<{ invoiceIds: number[] }> {
    return invoicing.draftInvoices(this.db, command);
  }

  removeDraftLine(command: DraftLineCommand): Promise<{ remainingLines: number }> {
    return invoicing.removeDraftLine(this.db, command);
  }

  discardDraft(command: InvoiceCommand): Promise<void> {
    return invoicing.discardDraft(this.db, command);
  }

  sendInvoice(command: SendInvoiceCommand): Promise<{ number: string }> {
    return invoicing.sendInvoice(this.db, command);
  }

  markInvoicePaid(command: MarkPaidCommand): Promise<void> {
    return invoicing.markInvoicePaid(this.db, command);
  }

  voidInvoice(command: VoidInvoiceCommand): Promise<void> {
    return invoicing.voidInvoice(this.db, command);
  }

  // -------------------------------------------------------------------------

  private async timezoneOf(organisationId: string): Promise<string | null> {
    const [row] = await this.db
      .select({ timezone: organisations.timezone })
      .from(organisations)
      .where(eq(organisations.id, organisationId));
    return row?.timezone ?? null;
  }

  /**
   * WHERE clause for a permit filter. Expects `permits`, `reference_codes`
   * and `ledger_codes` to be joined. Returns null for an unknown organisation.
   */
  private async permitWhere(filter: PermitFilter): Promise<SQL | null> {
    const timezone = await this.timezoneOf(filter.organisationId);
    if (!timezone) return null;

    const conditions: (SQL | undefined)[] = [eq(permits.organisationId, filter.organisationId)];
    if (filter.from) conditions.push(gte(permits.startsAt, startOfDayIn(filter.from, timezone)));
    if (filter.to)
      conditions.push(lt(permits.startsAt, startOfDayIn(addCalendarDays(filter.to, 1), timezone)));
    if (filter.departmentId !== undefined) conditions.push(eq(ledgerCodes.departmentId, filter.departmentId));
    if (filter.referenceCodeId !== undefined)
      conditions.push(eq(permits.referenceCodeId, filter.referenceCodeId));

    switch (filter.billing) {
      case "billable":
        conditions.push(ne(permits.status, "voided"), isNull(permits.invoiceId));
        break;
      case "invoiced":
        conditions.push(isNotNull(permits.invoiceId));
        break;
      case "voided":
        conditions.push(eq(permits.status, "voided"));
        break;
      case "all":
        break;
    }

    const search = normaliseSearch(filter.search);
    if (search) {
      const pattern = `${search.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
      conditions.push(
        or(
          sql`replace(replace(upper(${permits.plate}), ' ', ''), '-', '') like ${pattern}`,
          eq(permits.confirmationNumber, search),
        ),
      );
    }

    return and(...conditions) ?? null;
  }
}
