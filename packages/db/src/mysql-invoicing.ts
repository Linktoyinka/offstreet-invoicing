import {
  assertDraftableSelection,
  draftedDetail,
  InvoicingError,
  permitsUnavailable,
  planDrafts,
  recalculated,
  unavailableReason,
  type DraftablePermit,
  type DraftInvoicesCommand,
  type DraftLineCommand,
  type DraftPreview,
  type InvoiceActivityRow,
  type InvoiceCommand,
  type InvoiceDetail,
  type InvoiceFilter,
  type InvoiceGrouping,
  type InvoicePage,
  type InvoiceStatus,
  type InvoiceSummary,
  type Organisation,
} from "@offstreet/domain";
import { and, asc, count, desc, eq, inArray, sql } from "drizzle-orm";
import type { Database } from "./client";
import {
  departments,
  events,
  invoiceActivity,
  invoiceLines,
  invoices,
  ledgerCodes,
  organisations,
  permits,
  referenceCodes,
} from "./schema";

/** Anything that can run queries: the pool-backed db or an open transaction. */
type Executor = Pick<Database, "select" | "insert" | "update" | "delete">;

const organisationColumns = {
  id: organisations.id,
  name: organisations.name,
  site: organisations.site,
  invoicePrefix: organisations.invoicePrefix,
  timezone: organisations.timezone,
  currency: organisations.currency,
  paymentTermsDays: organisations.paymentTermsDays,
  gstNumber: organisations.gstNumber,
  remitTo: organisations.remitTo,
};

export async function findOrganisation(db: Executor, id: string): Promise<Organisation | null> {
  const [org] = await db.select(organisationColumns).from(organisations).where(eq(organisations.id, id));
  return org ?? null;
}

/** Permits with the reference code, ledger code, department and event drafting needs. */
async function loadDraftable(db: Executor, ids: readonly number[]): Promise<Map<number, DraftablePermit>> {
  if (ids.length === 0) return new Map();
  const rows = await db
    .select({
      permit: permits,
      referenceCode: referenceCodes.code,
      ledger: ledgerCodes,
      department: departments,
      eventName: events.name,
    })
    .from(permits)
    .innerJoin(referenceCodes, eq(referenceCodes.id, permits.referenceCodeId))
    .innerJoin(ledgerCodes, eq(ledgerCodes.id, referenceCodes.ledgerCodeId))
    .innerJoin(departments, eq(departments.id, ledgerCodes.departmentId))
    .leftJoin(events, eq(events.id, permits.eventId))
    .where(inArray(permits.id, [...ids]));
  return new Map(rows.map((r) => [r.permit.id, r]));
}

export async function previewDrafts(
  db: Database,
  organisationId: string,
  permitIds: readonly number[],
  groupBy: InvoiceGrouping,
): Promise<DraftPreview> {
  const ids = [...new Set(permitIds)];
  const [org, loaded] = await Promise.all([findOrganisation(db, organisationId), loadDraftable(db, ids)]);
  const unavailable: DraftPreview["unavailable"] = [];
  const draftable: DraftablePermit[] = [];
  for (const id of ids) {
    const p = loaded.get(id);
    const reason = unavailableReason(p?.permit, organisationId);
    if (reason) unavailable.push({ permitId: id, reason });
    else draftable.push(p!);
  }
  const plans = org ? planDrafts(org, draftable, groupBy) : [];
  return {
    groupBy,
    invoices: plans.map(({ lines, ...rest }) => ({ ...rest, lineCount: lines.length })),
    unavailable,
  };
}

/**
 * Drafting runs in one transaction. The selected permit rows are locked
 * first (SELECT ... FOR UPDATE), so a second person drafting an overlapping
 * selection waits, then sees the permits as already invoiced and fails
 * cleanly instead of billing them twice.
 */
export async function draftInvoices(
  db: Database,
  command: DraftInvoicesCommand,
): Promise<{ invoiceIds: number[] }> {
  const ids = assertDraftableSelection(command.permitIds);

  return db.transaction(async (tx) => {
    const org = await findOrganisation(tx, command.organisationId);
    if (!org) throw new InvoicingError("invoice_not_found", "Organisation not found.");

    // Availability must come from the locking read itself. Under REPEATABLE
    // READ a plain SELECT later in this transaction would read the snapshot
    // taken at its first read, and miss a draft committed while we waited
    // for the lock. (The integration race test caught exactly that.)
    const locked = await tx
      .select({
        id: permits.id,
        organisationId: permits.organisationId,
        status: permits.status,
        invoiceId: permits.invoiceId,
      })
      .from(permits)
      .where(inArray(permits.id, ids))
      .for("update");
    const current = new Map(locked.map((p) => [p.id, p]));
    const unavailable = ids.filter((id) => unavailableReason(current.get(id), org.id) !== null);
    if (unavailable.length > 0) throw permitsUnavailable(unavailable);
    const loaded = await loadDraftable(tx, ids);

    const plans = planDrafts(
      org,
      ids.map((id) => loaded.get(id)!),
      command.groupBy,
    );
    const invoiceIds: number[] = [];
    for (const plan of plans) {
      const [created] = await tx
        .insert(invoices)
        .values({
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
          createdAt: command.now,
        })
        .$returningId();
      const invoiceId = created!.id;

      await tx.insert(invoiceLines).values(plan.lines.map((line) => ({ invoiceId, ...line })));
      await tx
        .update(permits)
        .set({ invoiceId })
        .where(
          inArray(
            permits.id,
            plan.lines.map((l) => l.permitId),
          ),
        );
      await tx.insert(invoiceActivity).values({
        invoiceId,
        kind: "drafted",
        occurredAt: command.now,
        actor: command.actor,
        detail: draftedDetail(plan.lines.length),
      });
      invoiceIds.push(invoiceId);
    }
    return { invoiceIds };
  });
}

/** Locks a draft for change, or explains why it cannot be changed. */
async function lockDraft(tx: Executor, command: InvoiceCommand) {
  const [invoice] = await tx
    .select({ id: invoices.id, status: invoices.status, taxRateBps: invoices.taxRateBps })
    .from(invoices)
    .where(and(eq(invoices.id, command.invoiceId), eq(invoices.organisationId, command.organisationId)))
    .for("update");
  if (!invoice) throw new InvoicingError("invoice_not_found", "Invoice not found.");
  if (invoice.status !== "draft") throw new InvoicingError("not_a_draft", "Only drafts can be changed.");
  return invoice;
}

async function deleteDraft(tx: Executor, invoiceId: number) {
  await tx.update(permits).set({ invoiceId: null }).where(eq(permits.invoiceId, invoiceId));
  // Lines and activity go with it (ON DELETE CASCADE).
  await tx.delete(invoices).where(eq(invoices.id, invoiceId));
}

export async function removeDraftLine(
  db: Database,
  command: DraftLineCommand,
): Promise<{ remainingLines: number }> {
  return db.transaction(async (tx) => {
    const invoice = await lockDraft(tx, command);
    const [line] = await tx
      .select()
      .from(invoiceLines)
      .where(and(eq(invoiceLines.id, command.lineId), eq(invoiceLines.invoiceId, invoice.id)));
    if (!line) throw new InvoicingError("line_not_found", "That line is not on this draft.");

    await tx.delete(invoiceLines).where(eq(invoiceLines.id, line.id));
    await tx.update(permits).set({ invoiceId: null }).where(eq(permits.id, line.permitId));

    const remaining = await tx
      .select({ amountCents: invoiceLines.amountCents, serviceDate: invoiceLines.serviceDate })
      .from(invoiceLines)
      .where(eq(invoiceLines.invoiceId, invoice.id));
    if (remaining.length === 0) {
      await deleteDraft(tx, invoice.id);
      return { remainingLines: 0 };
    }

    await tx.update(invoices).set(recalculated(invoice, remaining)).where(eq(invoices.id, invoice.id));
    await tx.insert(invoiceActivity).values({
      invoiceId: invoice.id,
      kind: "line_removed",
      occurredAt: command.now,
      actor: command.actor,
      detail: line.description,
    });
    return { remainingLines: remaining.length };
  });
}

export async function discardDraft(db: Database, command: InvoiceCommand): Promise<void> {
  await db.transaction(async (tx) => {
    const invoice = await lockDraft(tx, command);
    await deleteDraft(tx, invoice.id);
  });
}

// ------------------------------------------------------------------- reads

const lineCountSql = sql<number>`(select count(*) from ${invoiceLines} where ${invoiceLines.invoiceId} = ${invoices.id})`;
/** The invoice's ledger code: its grouping code, or the one code all its lines share. */
const ledgerCodeSql = sql<string | null>`coalesce(
  (select ${ledgerCodes.code} from ${ledgerCodes} where ${ledgerCodes.id} = ${invoices.ledgerCodeId}),
  (select case when count(distinct ${invoiceLines.ledgerCode}) = 1 then min(${invoiceLines.ledgerCode}) end
     from ${invoiceLines} where ${invoiceLines.invoiceId} = ${invoices.id})
)`;

const summaryColumns = {
  id: invoices.id,
  number: invoices.number,
  status: invoices.status,
  departmentId: departments.id,
  departmentName: departments.name,
  departmentKind: departments.kind,
  ledgerCode: ledgerCodeSql,
  groupedBy: invoices.groupedBy,
  lineCount: lineCountSql,
  periodStart: invoices.periodStart,
  periodEnd: invoices.periodEnd,
  totalCents: invoices.totalCents,
  issuedOn: invoices.issuedOn,
  dueOn: invoices.dueOn,
  createdAt: invoices.createdAt,
};

export async function listInvoices(
  db: Database,
  filter: InvoiceFilter,
  page: number,
  pageSize: number,
): Promise<InvoicePage> {
  const inOrg = eq(invoices.organisationId, filter.organisationId);
  const where = filter.status ? and(inOrg, eq(invoices.status, filter.status)) : inOrg;

  const [rows, totals, byStatus] = await Promise.all([
    db
      .select(summaryColumns)
      .from(invoices)
      .innerJoin(departments, eq(departments.id, invoices.departmentId))
      .where(where)
      .orderBy(desc(invoices.createdAt), desc(invoices.id))
      .limit(pageSize)
      .offset((page - 1) * pageSize),
    db.select({ total: count() }).from(invoices).where(where),
    db.select({ status: invoices.status, n: count() }).from(invoices).where(inOrg).groupBy(invoices.status),
  ]);

  const counts: Record<InvoiceStatus, number> = { draft: 0, sent: 0, paid: 0, void: 0 };
  for (const row of byStatus) counts[row.status] = row.n;
  return {
    rows: rows.map((r): InvoiceSummary => ({ ...r, lineCount: Number(r.lineCount) })),
    total: totals[0]?.total ?? 0,
    counts,
    page,
    pageSize,
  };
}

export async function getInvoice(
  db: Database,
  organisationId: string,
  invoiceId: number,
): Promise<InvoiceDetail | null> {
  const [row] = await db
    .select({ invoice: invoices, department: departments, ledgerCode: ledgerCodeSql })
    .from(invoices)
    .innerJoin(departments, eq(departments.id, invoices.departmentId))
    .where(and(eq(invoices.id, invoiceId), eq(invoices.organisationId, organisationId)));
  if (!row) return null;

  const [org, lines, activity] = await Promise.all([
    findOrganisation(db, organisationId),
    db
      .select({
        id: invoiceLines.id,
        permitId: invoiceLines.permitId,
        confirmationNumber: permits.confirmationNumber,
        plate: permits.plate,
        region: permits.region,
        description: invoiceLines.description,
        ledgerCode: invoiceLines.ledgerCode,
        serviceDate: invoiceLines.serviceDate,
        amountCents: invoiceLines.amountCents,
      })
      .from(invoiceLines)
      .innerJoin(permits, eq(permits.id, invoiceLines.permitId))
      .where(eq(invoiceLines.invoiceId, invoiceId))
      .orderBy(asc(invoiceLines.serviceDate), asc(invoiceLines.id)),
    db
      .select({
        kind: invoiceActivity.kind,
        occurredAt: invoiceActivity.occurredAt,
        actor: invoiceActivity.actor,
        detail: invoiceActivity.detail,
      })
      .from(invoiceActivity)
      .where(eq(invoiceActivity.invoiceId, invoiceId))
      .orderBy(asc(invoiceActivity.occurredAt), asc(invoiceActivity.id)),
  ]);

  const { department } = row;
  return {
    invoice: row.invoice,
    organisation: org!,
    department: {
      id: department.id,
      name: department.name,
      kind: department.kind,
      contactName: department.contactName,
      contactEmail: department.contactEmail,
    },
    ledgerCode: row.ledgerCode,
    lines,
    activity: activity satisfies InvoiceActivityRow[],
  };
}
