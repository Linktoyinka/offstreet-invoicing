import {
  char,
  date,
  datetime,
  index,
  int,
  mysqlEnum,
  mysqlTable,
  primaryKey,
  smallint,
  text,
  timestamp,
  uniqueIndex,
  varchar,
} from "drizzle-orm/mysql-core";

/*
 * Conventions
 * - Money is stored as integer cents (INT is plenty for parking invoices).
 * - DATETIME columns hold UTC; the pool connects with time zone "Z".
 * - Calendar dates that belong on paper (issue date, due date, service
 *   date) are DATE columns in the organisation's own time zone.
 */

const utc = (name: string) => datetime(name, { mode: "date", fsp: 0 });
const calendarDate = (name: string) => date(name, { mode: "string" });

export const organisations = mysqlTable("organisations", {
  id: varchar("id", { length: 32 }).primaryKey(),
  name: varchar("name", { length: 120 }).notNull(),
  site: varchar("site", { length: 120 }).notNull(),
  invoicePrefix: varchar("invoice_prefix", { length: 8 }).notNull(),
  timezone: varchar("timezone", { length: 64 }).notNull().default("America/Regina"),
  currency: char("currency", { length: 3 }).$type<"CAD" | "USD">().notNull().default("CAD"),
  paymentTermsDays: smallint("payment_terms_days").notNull().default(30),
  gstNumber: varchar("gst_number", { length: 20 }),
  remitTo: varchar("remit_to", { length: 400 }).notNull(),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

export const departments = mysqlTable(
  "departments",
  {
    id: int("id").autoincrement().primaryKey(),
    organisationId: varchar("organisation_id", { length: 32 })
      .notNull()
      .references(() => organisations.id),
    name: varchar("name", { length: 120 }).notNull(),
    kind: mysqlEnum("kind", ["internal", "external"]).notNull().default("internal"),
    contactName: varchar("contact_name", { length: 120 }).notNull(),
    contactEmail: varchar("contact_email", { length: 190 }).notNull(),
  },
  (t) => [uniqueIndex("departments_org_name_uq").on(t.organisationId, t.name)],
);

export const ledgerCodes = mysqlTable(
  "ledger_codes",
  {
    id: int("id").autoincrement().primaryKey(),
    organisationId: varchar("organisation_id", { length: 32 })
      .notNull()
      .references(() => organisations.id),
    departmentId: int("department_id")
      .notNull()
      .references(() => departments.id),
    code: varchar("code", { length: 32 }).notNull(),
    description: varchar("description", { length: 160 }).notNull(),
  },
  (t) => [uniqueIndex("ledger_codes_org_code_uq").on(t.organisationId, t.code)],
);

/** Offstreet's reference codes (formerly billing codes): what a permit is issued under. */
export const referenceCodes = mysqlTable(
  "reference_codes",
  {
    id: int("id").autoincrement().primaryKey(),
    organisationId: varchar("organisation_id", { length: 32 })
      .notNull()
      .references(() => organisations.id),
    ledgerCodeId: int("ledger_code_id")
      .notNull()
      .references(() => ledgerCodes.id),
    code: varchar("code", { length: 32 }).notNull(),
    description: varchar("description", { length: 160 }).notNull(),
  },
  (t) => [uniqueIndex("reference_codes_org_code_uq").on(t.organisationId, t.code)],
);

export const events = mysqlTable(
  "events",
  {
    id: int("id").autoincrement().primaryKey(),
    organisationId: varchar("organisation_id", { length: 32 })
      .notNull()
      .references(() => organisations.id),
    departmentId: int("department_id")
      .notNull()
      .references(() => departments.id),
    name: varchar("name", { length: 160 }).notNull(),
    location: varchar("location", { length: 120 }).notNull(),
    startsAt: utc("starts_at").notNull(),
    endsAt: utc("ends_at").notNull(),
  },
  (t) => [index("events_org_starts_idx").on(t.organisationId, t.startsAt)],
);

export const permits = mysqlTable(
  "permits",
  {
    id: int("id").autoincrement().primaryKey(),
    organisationId: varchar("organisation_id", { length: 32 })
      .notNull()
      .references(() => organisations.id),
    confirmationNumber: varchar("confirmation_number", { length: 12 }).notNull(),
    plate: varchar("plate", { length: 10 }).notNull(),
    region: char("region", { length: 2 }).notNull(),
    permitType: mysqlEnum("permit_type", ["daily_visitor", "event", "multi_day", "contractor"]).notNull(),
    location: varchar("location", { length: 80 }).notNull(),
    referenceCodeId: int("reference_code_id")
      .notNull()
      .references(() => referenceCodes.id),
    eventId: int("event_id").references(() => events.id),
    startsAt: utc("starts_at").notNull(),
    endsAt: utc("ends_at").notNull(),
    amountCents: int("amount_cents").notNull(),
    status: mysqlEnum("status", ["active", "expired", "voided"]).notNull().default("active"),
    /** The open (non-void) invoice this permit is billed on, if any. */
    invoiceId: int("invoice_id"),
  },
  (t) => [
    uniqueIndex("permits_confirmation_uq").on(t.confirmationNumber),
    index("permits_org_starts_idx").on(t.organisationId, t.startsAt),
    index("permits_reference_code_idx").on(t.referenceCodeId),
    index("permits_invoice_idx").on(t.invoiceId),
    index("permits_plate_idx").on(t.plate),
  ],
);

export const invoices = mysqlTable(
  "invoices",
  {
    id: int("id").autoincrement().primaryKey(),
    organisationId: varchar("organisation_id", { length: 32 })
      .notNull()
      .references(() => organisations.id),
    /** Allocated when the invoice is sent; drafts have none (MySQL allows many NULLs under a unique index). */
    number: varchar("number", { length: 24 }),
    departmentId: int("department_id")
      .notNull()
      .references(() => departments.id),
    ledgerCodeId: int("ledger_code_id").references(() => ledgerCodes.id),
    groupedBy: mysqlEnum("grouped_by", ["department", "ledger_code"]).notNull(),
    status: mysqlEnum("status", ["draft", "sent", "paid", "void"]).notNull().default("draft"),
    periodStart: calendarDate("period_start").notNull(),
    periodEnd: calendarDate("period_end").notNull(),
    subtotalCents: int("subtotal_cents").notNull(),
    taxRateBps: smallint("tax_rate_bps").notNull(),
    taxCents: int("tax_cents").notNull(),
    totalCents: int("total_cents").notNull(),
    issuedOn: calendarDate("issued_on"),
    dueOn: calendarDate("due_on"),
    sentAt: utc("sent_at"),
    sentTo: varchar("sent_to", { length: 190 }),
    paidAt: utc("paid_at"),
    paymentReference: varchar("payment_reference", { length: 80 }),
    voidedAt: utc("voided_at"),
    voidReason: varchar("void_reason", { length: 200 }),
    /** Secret for the public card-payment page; external organisers only. */
    payToken: varchar("pay_token", { length: 64 }),
    createdAt: utc("created_at").notNull(),
  },
  (t) => [
    uniqueIndex("invoices_number_uq").on(t.number),
    uniqueIndex("invoices_pay_token_uq").on(t.payToken),
    index("invoices_org_status_idx").on(t.organisationId, t.status),
    index("invoices_org_due_idx").on(t.organisationId, t.dueOn),
  ],
);

export const invoiceLines = mysqlTable(
  "invoice_lines",
  {
    id: int("id").autoincrement().primaryKey(),
    invoiceId: int("invoice_id")
      .notNull()
      .references(() => invoices.id, { onDelete: "cascade" }),
    permitId: int("permit_id")
      .notNull()
      .references(() => permits.id),
    description: varchar("description", { length: 200 }).notNull(),
    ledgerCode: varchar("ledger_code", { length: 32 }).notNull(),
    serviceDate: calendarDate("service_date").notNull(),
    amountCents: int("amount_cents").notNull(),
  },
  (t) => [index("invoice_lines_invoice_idx").on(t.invoiceId)],
);

/** One counter per organisation and year, bumped under a row lock. */
export const invoiceNumberSequences = mysqlTable(
  "invoice_number_sequences",
  {
    organisationId: varchar("organisation_id", { length: 32 })
      .notNull()
      .references(() => organisations.id),
    year: smallint("year").notNull(),
    nextValue: int("next_value").notNull(),
  },
  (t) => [primaryKey({ columns: [t.organisationId, t.year] })],
);

export const invoiceActivity = mysqlTable(
  "invoice_activity",
  {
    id: int("id").autoincrement().primaryKey(),
    invoiceId: int("invoice_id")
      .notNull()
      .references(() => invoices.id, { onDelete: "cascade" }),
    kind: mysqlEnum("kind", ["drafted", "line_removed", "sent", "paid", "voided"]).notNull(),
    occurredAt: utc("occurred_at").notNull(),
    actor: varchar("actor", { length: 120 }).notNull(),
    detail: varchar("detail", { length: 300 }),
  },
  (t) => [index("invoice_activity_invoice_idx").on(t.invoiceId, t.occurredAt)],
);

/**
 * Emails the app would deliver. There is no mail provider in the concept,
 * so sending an invoice stores its email here and the UI shows it.
 */
export const emailOutbox = mysqlTable(
  "email_outbox",
  {
    id: int("id").autoincrement().primaryKey(),
    invoiceId: int("invoice_id")
      .notNull()
      .references(() => invoices.id, { onDelete: "cascade" }),
    to: varchar("to_address", { length: 190 }).notNull(),
    subject: varchar("subject", { length: 300 }).notNull(),
    body: text("body").notNull(),
    createdAt: utc("created_at").notNull(),
  },
  (t) => [index("email_outbox_invoice_idx").on(t.invoiceId)],
);
