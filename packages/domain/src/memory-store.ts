import {
  assertDraftableSelection,
  InvoicingError,
  planDrafts,
  unavailableReason,
  type DraftablePermit,
} from "./invoicing";
import type { OpenInvoice } from "./aging";
import type { PostedInvoice } from "./ledger-export";
import { acceptsCardPayment, checkCardPayment, newPayToken, payUrl } from "./card-payment";
import {
  assertEmail,
  assertPaidOn,
  assertTransition,
  formatInvoiceNumber,
  invoiceEmail,
  issueDates,
} from "./lifecycle";
import { calculateTotals } from "./money";
import type {
  DraftInvoicesCommand,
  DraftLineCommand,
  InvoiceCommand,
  MarkPaidCommand,
  RecordCardPaymentCommand,
  SendInvoiceCommand,
  VoidInvoiceCommand,
  InvoicingReads,
  InvoicingWrites,
} from "./ports";
import {
  invoiceLabel,
  normaliseSearch,
  type DraftPreview,
  type InvoiceActivityRow,
  type OutboxEmail,
  type InvoiceDetail,
  type InvoiceFilter,
  type InvoicePage,
  type InvoiceSummary,
  type PermitAmount,
  type PermitFilter,
  type PermitFilterOptions,
  type PermitPage,
  type PermitRow,
} from "./read-models";
import { buildSampleData, type SampleDataset } from "./sample-data";
import { applySampleHistory } from "./sample-history";
import { addCalendarDays, calendarDayIn, startOfDayIn } from "./time";
import type { Invoice, InvoiceGrouping, InvoiceLine, InvoiceStatus, Organisation, Permit } from "./types";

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
 * store; the shared contract suites run the same tests against both.
 */
export class MemoryStore implements InvoicingReads, InvoicingWrites {
  readonly kind = "memory" as const;
  protected readonly data: SampleDataset;
  protected readonly invoices: Invoice[] = [];
  protected readonly invoiceLines: InvoiceLine[] = [];
  protected readonly activity: (InvoiceActivityRow & { invoiceId: number })[] = [];
  private nextInvoiceId = 1;
  private nextLineId = 1;
  /** Next invoice number per `organisation|year`. */
  private readonly sequences = new Map<string, number>();
  protected readonly outbox: (OutboxEmail & { invoiceId: number })[] = [];

  /** Starts from a copy of `data`, so tests can change it freely. */
  constructor(data: SampleDataset = emptyDataset()) {
    this.data = structuredClone(data);
  }

  /** A store loaded with the sample permits only, no invoices. */
  static withSampleData(): MemoryStore {
    return new MemoryStore(buildSampleData());
  }

  /** Sample permits plus the sample invoicing history: what `db:seed` writes. */
  static async withSampleHistory(): Promise<MemoryStore> {
    const store = MemoryStore.withSampleData();
    await applySampleHistory(store);
    return store;
  }

  async ping(): Promise<void> {}

  // ------------------------------------------------------------------ reads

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

  async previewDrafts(
    organisationId: string,
    permitIds: readonly number[],
    groupBy: InvoiceGrouping,
  ): Promise<DraftPreview> {
    const org = this.data.organisations.find((o) => o.id === organisationId);
    const unavailable: DraftPreview["unavailable"] = [];
    const draftable: DraftablePermit[] = [];
    for (const id of new Set(permitIds)) {
      const permit = this.data.permits.find((p) => p.id === id);
      const reason = unavailableReason(permit, organisationId);
      if (reason) unavailable.push({ permitId: id, reason });
      else draftable.push(this.draftable(permit!));
    }
    const invoices = org ? planDrafts(org, draftable, groupBy) : [];
    return {
      groupBy,
      invoices: invoices.map(({ lines, ...rest }) => ({ ...rest, lineCount: lines.length })),
      unavailable,
    };
  }

  async listInvoices(filter: InvoiceFilter, page: number, pageSize: number): Promise<InvoicePage> {
    const mine = this.invoices.filter((i) => i.organisationId === filter.organisationId);
    const counts: Record<InvoiceStatus, number> = { draft: 0, sent: 0, paid: 0, void: 0 };
    for (const invoice of mine) counts[invoice.status]++;
    const matching = mine
      .filter((i) => !filter.status || i.status === filter.status)
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime() || b.id - a.id);
    const start = (page - 1) * pageSize;
    return {
      rows: matching.slice(start, start + pageSize).map((i) => this.summary(i)),
      total: matching.length,
      counts,
      page,
      pageSize,
    };
  }

  async getInvoice(organisationId: string, invoiceId: number): Promise<InvoiceDetail | null> {
    const invoice = this.invoices.find((i) => i.id === invoiceId && i.organisationId === organisationId);
    if (!invoice) return null;
    const department = this.data.departments.find((d) => d.id === invoice.departmentId)!;
    const permitsById = new Map(this.data.permits.map((p) => [p.id, p]));
    return {
      invoice: structuredClone(invoice),
      organisation: structuredClone(this.organisation(organisationId)),
      department: {
        id: department.id,
        name: department.name,
        kind: department.kind,
        contactName: department.contactName,
        contactEmail: department.contactEmail,
      },
      ledgerCode: this.summary(invoice).ledgerCode,
      lines: this.invoiceLines
        .filter((l) => l.invoiceId === invoice.id)
        .sort((a, b) => a.serviceDate.localeCompare(b.serviceDate) || a.id - b.id)
        .map((l) => {
          const permit = permitsById.get(l.permitId)!;
          return {
            id: l.id,
            permitId: l.permitId,
            confirmationNumber: permit.confirmationNumber,
            plate: permit.plate,
            region: permit.region,
            description: l.description,
            ledgerCode: l.ledgerCode,
            serviceDate: l.serviceDate,
            amountCents: l.amountCents,
          };
        }),
      activity: this.activity
        .filter((a) => a.invoiceId === invoice.id)
        .map(({ kind, occurredAt, actor, detail }) => ({ kind, occurredAt, actor, detail })),
      emails: this.outbox
        .filter((e) => e.invoiceId === invoice.id)
        .map(({ to, subject, body, createdAt }) => ({ to, subject, body, createdAt })),
    };
  }

  async listPostedInvoices(organisationId: string, from: string, to: string): Promise<PostedInvoice[]> {
    return this.invoices
      .filter(
        (i) =>
          i.organisationId === organisationId &&
          (i.status === "sent" || i.status === "paid") &&
          i.issuedOn !== null &&
          i.issuedOn >= from &&
          i.issuedOn <= to,
      )
      .map((i) => {
        const byLedger = new Map<string, number>();
        for (const line of this.invoiceLines.filter((l) => l.invoiceId === i.id)) {
          byLedger.set(line.ledgerCode, (byLedger.get(line.ledgerCode) ?? 0) + line.amountCents);
        }
        return {
          id: i.id,
          number: i.number!,
          issuedOn: i.issuedOn!,
          departmentName: this.data.departments.find((d) => d.id === i.departmentId)!.name,
          taxCents: i.taxCents,
          byLedger: [...byLedger].map(([ledgerCode, netCents]) => ({ ledgerCode, netCents })),
        };
      });
  }

  async getInvoiceByPayToken(payToken: string): Promise<InvoiceDetail | null> {
    const invoice = this.invoices.find((i) => i.payToken !== null && i.payToken === payToken);
    return invoice ? this.getInvoice(invoice.organisationId, invoice.id) : null;
  }

  async listOpenInvoices(organisationId: string): Promise<OpenInvoice[]> {
    return this.invoices
      .filter((i) => i.organisationId === organisationId && i.status === "sent")
      .map((i) => {
        const department = this.data.departments.find((d) => d.id === i.departmentId)!;
        return {
          id: i.id,
          number: i.number!,
          departmentId: department.id,
          departmentName: department.name,
          departmentKind: department.kind,
          issuedOn: i.issuedOn!,
          dueOn: i.dueOn!,
          totalCents: i.totalCents,
        };
      })
      .sort((a, b) => a.dueOn.localeCompare(b.dueOn) || a.id - b.id);
  }

  // ----------------------------------------------------------------- writes

  async draftInvoices(command: DraftInvoicesCommand): Promise<{ invoiceIds: number[] }> {
    const ids = assertDraftableSelection(command.permitIds);
    const org = this.organisation(command.organisationId);

    const permits = ids.map((id) => this.data.permits.find((p) => p.id === id));
    const unavailable = ids.filter((_, i) => unavailableReason(permits[i], org.id) !== null);
    if (unavailable.length > 0) throw permitsUnavailable(unavailable);

    const plans = planDrafts(
      org,
      permits.map((p) => this.draftable(p!)),
      command.groupBy,
    );
    const invoiceIds: number[] = [];
    for (const plan of plans) {
      const invoice: Invoice = {
        id: this.nextInvoiceId++,
        organisationId: org.id,
        number: null,
        departmentId: plan.departmentId,
        ledgerCodeId: plan.ledgerCodeId,
        groupedBy: plan.groupedBy,
        status: "draft",
        periodStart: plan.periodStart,
        periodEnd: plan.periodEnd,
        subtotalCents: plan.subtotalCents,
        taxRateBps: plan.taxRateBps,
        taxCents: plan.taxCents,
        totalCents: plan.totalCents,
        issuedOn: null,
        dueOn: null,
        sentAt: null,
        sentTo: null,
        paidAt: null,
        paymentReference: null,
        voidedAt: null,
        voidReason: null,
        payToken: null,
        createdAt: command.now,
      };
      this.invoices.push(invoice);
      for (const line of plan.lines) {
        this.invoiceLines.push({ id: this.nextLineId++, invoiceId: invoice.id, ...line });
        this.data.permits.find((p) => p.id === line.permitId)!.invoiceId = invoice.id;
      }
      this.log(invoice.id, command, "drafted", draftedDetail(plan.lines.length));
      invoiceIds.push(invoice.id);
    }
    return { invoiceIds };
  }

  async removeDraftLine(command: DraftLineCommand): Promise<{ remainingLines: number }> {
    const invoice = this.draftFor(command);
    const line = this.invoiceLines.find((l) => l.id === command.lineId && l.invoiceId === invoice.id);
    if (!line) throw new InvoicingError("line_not_found", "That line is not on this draft.");

    remove(this.invoiceLines, (l) => l.id === line.id);
    this.data.permits.find((p) => p.id === line.permitId)!.invoiceId = null;
    const remaining = this.invoiceLines.filter((l) => l.invoiceId === invoice.id);
    if (remaining.length === 0) {
      await this.discardDraft(command);
      return { remainingLines: 0 };
    }
    Object.assign(invoice, recalculated(invoice, remaining));
    this.log(invoice.id, command, "line_removed", line.description);
    return { remainingLines: remaining.length };
  }

  async discardDraft(command: InvoiceCommand): Promise<void> {
    const invoice = this.draftFor(command);
    for (const permit of this.data.permits) if (permit.invoiceId === invoice.id) permit.invoiceId = null;
    remove(this.invoiceLines, (l) => l.invoiceId === invoice.id);
    remove(this.activity, (a) => a.invoiceId === invoice.id);
    remove(this.invoices, (i) => i.id === invoice.id);
  }

  async sendInvoice(command: SendInvoiceCommand): Promise<{ number: string }> {
    const invoice = this.invoiceFor(command);
    assertTransition(invoice, "send");
    const org = this.organisation(invoice.organisationId);
    const detail = (await this.getInvoice(org.id, invoice.id))!;
    const to = assertEmail(command.to ?? detail.department.contactEmail);

    const { issuedOn, dueOn, year } = issueDates(command.now, org.timezone, org.paymentTermsDays);
    const key = `${org.id}|${year}`;
    const sequence = this.sequences.get(key) ?? 1;
    this.sequences.set(key, sequence + 1);
    const number = formatInvoiceNumber(org.invoicePrefix, year, sequence);

    const payToken = acceptsCardPayment(detail.department.kind) ? newPayToken() : null;
    Object.assign(invoice, {
      number,
      status: "sent",
      issuedOn,
      dueOn,
      sentAt: command.now,
      sentTo: to,
      payToken,
    });
    const link = payToken && command.payLinkBase ? payUrl(command.payLinkBase, payToken) : undefined;
    const email = invoiceEmail(detail, number, dueOn, link);
    this.outbox.push({ invoiceId: invoice.id, to, ...email, createdAt: command.now });
    this.log(invoice.id, command, "sent", `Emailed to ${to}`);
    return { number };
  }

  async markInvoicePaid(command: MarkPaidCommand): Promise<void> {
    const invoice = this.invoiceFor(command);
    assertTransition(invoice, "pay");
    const org = this.organisation(invoice.organisationId);
    const paidOn = assertPaidOn(command.paidOn, invoice.issuedOn, calendarDayIn(command.now, org.timezone));
    const reference = requireText(command.reference, "Enter the payment reference.", 80);
    Object.assign(invoice, {
      status: "paid",
      paidAt: startOfDayIn(paidOn, org.timezone),
      paymentReference: reference,
    });
    this.log(invoice.id, command, "paid", `Paid ${paidOn}, ref. ${reference}`);
  }

  async recordCardPayment(
    command: RecordCardPaymentCommand,
  ): Promise<{ invoiceId: number; outcome: "paid" | "already_paid" }> {
    const invoice = this.invoices.find((i) => i.payToken !== null && i.payToken === command.payToken);
    if (!invoice) throw new InvoicingError("invoice_not_found", "Invoice not found.");
    const org = this.organisation(invoice.organisationId);
    if (checkCardPayment(invoice, org.currency, command.payment) === "already_paid") {
      return { invoiceId: invoice.id, outcome: "already_paid" };
    }
    const reference = command.payment.reference.trim();
    Object.assign(invoice, { status: "paid", paidAt: command.payment.paidAt, paymentReference: reference });
    this.log(invoice.id, command, "paid", `Paid by card, ref. ${reference}`);
    return { invoiceId: invoice.id, outcome: "paid" };
  }

  async voidInvoice(command: VoidInvoiceCommand): Promise<void> {
    const invoice = this.invoiceFor(command);
    assertTransition(invoice, "void");
    const reason = requireText(command.reason, "Say why the invoice is being voided.", 200);
    Object.assign(invoice, { status: "void", voidedAt: command.now, voidReason: reason });
    for (const permit of this.data.permits) if (permit.invoiceId === invoice.id) permit.invoiceId = null;
    this.log(invoice.id, command, "voided", reason);
  }

  // ---------------------------------------------------------------- helpers

  protected invoiceFor(command: InvoiceCommand): Invoice {
    const invoice = this.invoices.find(
      (i) => i.id === command.invoiceId && i.organisationId === command.organisationId,
    );
    if (!invoice) throw new InvoicingError("invoice_not_found", "Invoice not found.");
    return invoice;
  }

  protected organisation(id: string): Organisation {
    const org = this.data.organisations.find((o) => o.id === id);
    if (!org) throw new Error(`Unknown organisation ${id}`);
    return org;
  }

  protected log(
    invoiceId: number,
    command: { actor: string; now: Date },
    kind: InvoiceActivityRow["kind"],
    detail: string | null,
  ) {
    this.activity.push({ invoiceId, kind, occurredAt: command.now, actor: command.actor, detail });
  }

  protected draftFor(command: InvoiceCommand): Invoice {
    const invoice = this.invoices.find(
      (i) => i.id === command.invoiceId && i.organisationId === command.organisationId,
    );
    if (!invoice) throw new InvoicingError("invoice_not_found", "Invoice not found.");
    if (invoice.status !== "draft") throw new InvoicingError("not_a_draft", "Only drafts can be changed.");
    return invoice;
  }

  protected draftable(permit: Permit): DraftablePermit {
    const reference = this.data.referenceCodes.find((r) => r.id === permit.referenceCodeId)!;
    const ledger = this.data.ledgerCodes.find((l) => l.id === reference.ledgerCodeId)!;
    const department = this.data.departments.find((d) => d.id === ledger.departmentId)!;
    const event = permit.eventId === null ? undefined : this.data.events.find((e) => e.id === permit.eventId);
    return { permit, referenceCode: reference.code, ledger, department, eventName: event?.name ?? null };
  }

  protected summary(invoice: Invoice): InvoiceSummary {
    const department = this.data.departments.find((d) => d.id === invoice.departmentId)!;
    const lines = this.invoiceLines.filter((l) => l.invoiceId === invoice.id);
    const codes = [...new Set(lines.map((l) => l.ledgerCode))];
    const ledgerCode =
      invoice.ledgerCodeId !== null
        ? this.data.ledgerCodes.find((l) => l.id === invoice.ledgerCodeId)!.code
        : codes.length === 1
          ? codes[0]!
          : null;
    return {
      id: invoice.id,
      number: invoice.number,
      status: invoice.status,
      departmentId: department.id,
      departmentName: department.name,
      departmentKind: department.kind,
      ledgerCode,
      groupedBy: invoice.groupedBy,
      lineCount: lines.length,
      periodStart: invoice.periodStart,
      periodEnd: invoice.periodEnd,
      totalCents: invoice.totalCents,
      issuedOn: invoice.issuedOn,
      dueOn: invoice.dueOn,
      createdAt: invoice.createdAt,
    };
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
      invoiceNumber: invoice ? invoiceLabel(invoice) : null,
      referenceCode: reference.code,
      ledgerCode: ledger.code,
      departmentId: department.id,
      departmentName: department.name,
      eventName: event?.name ?? null,
    };
  }
}

function remove<T>(items: T[], predicate: (item: T) => boolean): void {
  for (let i = items.length - 1; i >= 0; i--) if (predicate(items[i]!)) items.splice(i, 1);
}

export function draftedDetail(lineCount: number): string {
  return `Drafted from ${lineCount} permit${lineCount === 1 ? "" : "s"}`;
}

export function permitsUnavailable(permitIds: number[]): InvoicingError {
  return new InvoicingError(
    "permits_unavailable",
    `${permitIds.length} of the selected permits can no longer be billed. Refresh the list and try again.`,
    permitIds,
  );
}

/** Totals and service period after a draft's lines change. */
export function recalculated(
  invoice: Pick<Invoice, "taxRateBps">,
  lines: readonly Pick<InvoiceLine, "amountCents" | "serviceDate">[],
): Pick<Invoice, "subtotalCents" | "taxCents" | "totalCents" | "periodStart" | "periodEnd"> {
  const days = lines.map((l) => l.serviceDate).sort();
  return {
    ...calculateTotals(
      lines.map((l) => l.amountCents),
      invoice.taxRateBps,
    ),
    periodStart: days[0]!,
    periodEnd: days[days.length - 1]!,
  };
}

/** Trims free text and rejects it when empty or too long. */
export function requireText(value: string, message: string, max: number): string {
  const text = value.trim();
  if (!text || text.length > max) throw new InvoicingError("invalid_input", message);
  return text;
}
