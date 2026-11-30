import {
  acceptsCardPayment,
  assertDraftableSelection,
  checkCardPayment,
  newPayToken,
  payUrl,
  type RecordCardPaymentCommand,
  assertEmail,
  assertPaidOn,
  assertTransition,
  calendarDayIn,
  formatInvoiceNumber,
  invoiceEmail,
  issueDates,
  requireText,
  startOfDayIn,
  type MarkPaidCommand,
  type OpenInvoice,
  type PostedInvoice,
  type SendInvoiceCommand,
  type VoidInvoiceCommand,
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
import { and, asc, count, desc, eq, gte, inArray, lte, sql } from "drizzle-orm";
import type { Database } from "./client";
import {
  departments,
  emailOutbox,
  invoiceNumberSequences,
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
  db: Executor,
  organisationId: string,
  invoiceId: number,
): Promise<InvoiceDetail | null> {
  const [row] = await db
    .select({ invoice: invoices, department: departments, ledgerCode: ledgerCodeSql })
    .from(invoices)
    .innerJoin(departments, eq(departments.id, invoices.departmentId))
    .where(and(eq(invoices.id, invoiceId), eq(invoices.organisationId, organisationId)));
  if (!row) return null;

  const [org, lines, activity, emails] = await Promise.all([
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
    db
      .select({
        to: emailOutbox.to,
        subject: emailOutbox.subject,
        body: emailOutbox.body,
        createdAt: emailOutbox.createdAt,
      })
      .from(emailOutbox)
      .where(eq(emailOutbox.invoiceId, invoiceId))
      .orderBy(asc(emailOutbox.id)),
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
    emails,
  };
}

// --------------------------------------------------------------- lifecycle

/** Locks any invoice in the organisation for a status change. */
async function lockInvoice(tx: Executor, command: { organisationId: string; invoiceId: number }) {
  const [invoice] = await tx
    .select({ id: invoices.id, status: invoices.status, issuedOn: invoices.issuedOn })
    .from(invoices)
    .where(and(eq(invoices.id, command.invoiceId), eq(invoices.organisationId, command.organisationId)))
    .for("update");
  if (!invoice) throw new InvoicingError("invoice_not_found", "Invoice not found.");
  return invoice;
}

/**
 * Next number for an organisation and year, under an exclusive lock on the
 * counter row, so two invoices sent at the same moment cannot share a number
 * and the sequence has no gaps.
 *
 * The row is read with FOR UPDATE before any insert. An earlier version ran
 * INSERT IGNORE first; on an existing row that takes a shared lock, and two
 * concurrent sends then deadlocked upgrading it (the integration test hit
 * ER_LOCK_DEADLOCK).
 */
async function allocateNumber(tx: Executor, org: Organisation, year: number): Promise<string> {
  const where = and(eq(invoiceNumberSequences.organisationId, org.id), eq(invoiceNumberSequences.year, year));
  const lockCounter = () =>
    tx
      .select({ nextValue: invoiceNumberSequences.nextValue })
      .from(invoiceNumberSequences)
      .where(where)
      .for("update");

  let [row] = await lockCounter();
  if (!row) {
    // First invoice of the year. If another send creates the row first, our
    // insert is ignored and the locking read below waits for that send.
    await tx.insert(invoiceNumberSequences).ignore().values({ organisationId: org.id, year, nextValue: 1 });
    [row] = await lockCounter();
  }
  await tx
    .update(invoiceNumberSequences)
    .set({ nextValue: row!.nextValue + 1 })
    .where(where);
  return formatInvoiceNumber(org.invoicePrefix, year, row!.nextValue);
}

/**
 * InnoDB may still pick a deadlock victim in rare interleavings (for
 * example two first-of-the-year sends). The whole transaction rolled back,
 * so running it again is safe.
 */
async function retryOnDeadlock<T>(run: () => Promise<T>, attempts = 3): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await run();
    } catch (error) {
      const code = (error as { cause?: { code?: string } }).cause?.code ?? (error as { code?: string }).code;
      if (code !== "ER_LOCK_DEADLOCK" || attempt >= attempts) throw error;
    }
  }
}

export async function sendInvoice(db: Database, command: SendInvoiceCommand): Promise<{ number: string }> {
  return retryOnDeadlock(() =>
    db.transaction(async (tx) => {
      const locked = await lockInvoice(tx, command);
      assertTransition(locked, "send");
      const detail = (await getInvoice(tx, command.organisationId, command.invoiceId))!;
      const org = detail.organisation;
      const to = assertEmail(command.to ?? detail.department.contactEmail);
      const { issuedOn, dueOn, year } = issueDates(command.now, org.timezone, org.paymentTermsDays);
      const number = await allocateNumber(tx, org, year);

      const payToken = acceptsCardPayment(detail.department.kind) ? newPayToken() : null;
      await tx
        .update(invoices)
        .set({ number, status: "sent", issuedOn, dueOn, sentAt: command.now, sentTo: to, payToken })
        .where(eq(invoices.id, locked.id));
      const link = payToken && command.payLinkBase ? payUrl(command.payLinkBase, payToken) : undefined;
      const email = invoiceEmail(detail, number, dueOn, link);
      await tx.insert(emailOutbox).values({ invoiceId: locked.id, to, ...email, createdAt: command.now });
      await tx.insert(invoiceActivity).values({
        invoiceId: locked.id,
        kind: "sent",
        occurredAt: command.now,
        actor: command.actor,
        detail: `Emailed to ${to}`,
      });
      return { number };
    }),
  );
}

export async function markInvoicePaid(db: Database, command: MarkPaidCommand): Promise<void> {
  await db.transaction(async (tx) => {
    const locked = await lockInvoice(tx, command);
    assertTransition(locked, "pay");
    const org = (await findOrganisation(tx, command.organisationId))!;
    const paidOn = assertPaidOn(command.paidOn, locked.issuedOn, calendarDayIn(command.now, org.timezone));
    const reference = requireText(command.reference, "Enter the payment reference.", 80);
    await tx
      .update(invoices)
      .set({ status: "paid", paidAt: startOfDayIn(paidOn, org.timezone), paymentReference: reference })
      .where(eq(invoices.id, locked.id));
    await tx.insert(invoiceActivity).values({
      invoiceId: locked.id,
      kind: "paid",
      occurredAt: command.now,
      actor: command.actor,
      detail: `Paid ${paidOn}, ref. ${reference}`,
    });
  });
}

export async function voidInvoice(db: Database, command: VoidInvoiceCommand): Promise<void> {
  await db.transaction(async (tx) => {
    const locked = await lockInvoice(tx, command);
    assertTransition(locked, "void");
    const reason = requireText(command.reason, "Say why the invoice is being voided.", 200);
    await tx
      .update(invoices)
      .set({ status: "void", voidedAt: command.now, voidReason: reason })
      .where(eq(invoices.id, locked.id));
    await tx.update(permits).set({ invoiceId: null }).where(eq(permits.invoiceId, locked.id));
    await tx.insert(invoiceActivity).values({
      invoiceId: locked.id,
      kind: "voided",
      occurredAt: command.now,
      actor: command.actor,
      detail: reason,
    });
  });
}

/** Sent, unpaid invoices for the aging report, soonest due first. */
export async function listOpenInvoices(db: Database, organisationId: string): Promise<OpenInvoice[]> {
  const rows = await db
    .select({
      id: invoices.id,
      number: invoices.number,
      departmentId: departments.id,
      departmentName: departments.name,
      departmentKind: departments.kind,
      issuedOn: invoices.issuedOn,
      dueOn: invoices.dueOn,
      totalCents: invoices.totalCents,
    })
    .from(invoices)
    .innerJoin(departments, eq(departments.id, invoices.departmentId))
    .where(and(eq(invoices.organisationId, organisationId), eq(invoices.status, "sent")))
    .orderBy(asc(invoices.dueOn), asc(invoices.id));
  // Sent invoices always have a number and dates; the columns are nullable only for drafts.
  return rows.map((r) => ({ ...r, number: r.number!, issuedOn: r.issuedOn!, dueOn: r.dueOn! }));
}

// ------------------------------------------------------------ card payment

export async function getInvoiceByPayToken(db: Database, payToken: string): Promise<InvoiceDetail | null> {
  const [row] = await db
    .select({ id: invoices.id, organisationId: invoices.organisationId })
    .from(invoices)
    .where(eq(invoices.payToken, payToken));
  return row ? getInvoice(db, row.organisationId, row.id) : null;
}

/**
 * Records a confirmed card payment. The invoice row is locked first, so the
 * checkout return page and the webhook arriving together cannot both write:
 * the second sees the invoice paid with the same reference and returns
 * `already_paid`.
 */
export async function recordCardPayment(
  db: Database,
  command: RecordCardPaymentCommand,
): Promise<{ invoiceId: number; outcome: "paid" | "already_paid" }> {
  return db.transaction(async (tx) => {
    const [invoice] = await tx
      .select({
        id: invoices.id,
        organisationId: invoices.organisationId,
        status: invoices.status,
        totalCents: invoices.totalCents,
        paymentReference: invoices.paymentReference,
        payToken: invoices.payToken,
      })
      .from(invoices)
      .where(eq(invoices.payToken, command.payToken))
      .for("update");
    if (!invoice) throw new InvoicingError("invoice_not_found", "Invoice not found.");
    const org = (await findOrganisation(tx, invoice.organisationId))!;
    if (checkCardPayment(invoice, org.currency, command.payment) === "already_paid") {
      return { invoiceId: invoice.id, outcome: "already_paid" as const };
    }
    const reference = command.payment.reference.trim();
    await tx
      .update(invoices)
      .set({ status: "paid", paidAt: command.payment.paidAt, paymentReference: reference })
      .where(eq(invoices.id, invoice.id));
    await tx.insert(invoiceActivity).values({
      invoiceId: invoice.id,
      kind: "paid",
      occurredAt: command.now,
      actor: command.actor,
      detail: `Paid by card, ref. ${reference}`,
    });
    return { invoiceId: invoice.id, outcome: "paid" as const };
  });
}

// ---------------------------------------------------------------- ledger

/**
 * Sent and paid invoices issued in [from, to], with net cents summed per
 * ledger code in SQL (one row per invoice and code).
 */
export async function listPostedInvoices(
  db: Database,
  organisationId: string,
  from: string,
  to: string,
): Promise<PostedInvoice[]> {
  const rows = await db
    .select({
      id: invoices.id,
      number: invoices.number,
      issuedOn: invoices.issuedOn,
      departmentName: departments.name,
      taxCents: invoices.taxCents,
      ledgerCode: invoiceLines.ledgerCode,
      netCents: sql<string>`sum(${invoiceLines.amountCents})`,
    })
    .from(invoices)
    .innerJoin(departments, eq(departments.id, invoices.departmentId))
    .innerJoin(invoiceLines, eq(invoiceLines.invoiceId, invoices.id))
    .where(
      and(
        eq(invoices.organisationId, organisationId),
        inArray(invoices.status, ["sent", "paid"]),
        gte(invoices.issuedOn, from),
        lte(invoices.issuedOn, to),
      ),
    )
    .groupBy(invoices.id, invoiceLines.ledgerCode)
    .orderBy(asc(invoices.issuedOn), asc(invoices.id), asc(invoiceLines.ledgerCode));

  const byInvoice = new Map<number, PostedInvoice>();
  for (const r of rows) {
    let invoice = byInvoice.get(r.id);
    if (!invoice) {
      invoice = {
        id: r.id,
        number: r.number!,
        issuedOn: r.issuedOn!,
        departmentName: r.departmentName,
        taxCents: r.taxCents,
        byLedger: [],
      };
      byInvoice.set(r.id, invoice);
    }
    // SUM() arrives as a DECIMAL string from mysql2.
    invoice.byLedger.push({ ledgerCode: r.ledgerCode, netCents: Number(r.netCents) });
  }
  return [...byInvoice.values()];
}
