# Offstreet Invoicing

Department invoicing for permit and event parking. Pick permits from the permit list, group them by department or ledger code, issue an invoice, send it, take card payment, and export the ledger.

Built as a concept for Offstreet. Sample data only. Not affiliated with Offstreet Technology Inc.

## Stack

- Turborepo npm monorepo
- React, TypeScript and Tailwind
- tRPC between the dashboard and the API, typed end to end
- Node and TypeScript, with commands (writes) kept apart from queries (reads)
- MySQL
- Vitest and Playwright

## Getting started

Needs Node 22 or later (CI uses the version in `.nvmrc`).

```bash
npm install
npm run dev        # dashboard on http://localhost:4610
```

Other tasks run across every workspace through Turborepo:

```bash
npm run lint
npm run typecheck
npm test
npm run build
```

### Database

Without a database the dashboard runs on an in-memory store. To use MySQL 8, put the connection in `.env.local` at the repo root (never committed):

```bash
DATABASE_URL=mysql://user:password@host:port/database?ssl-mode=REQUIRED
# Only for managed services that sign with their own CA (Aiven, for example):
# Put it on one line, with \n where the line breaks were.
DATABASE_CA_CERT=-----BEGIN CERTIFICATE-----\nMIIE...\n-----END CERTIFICATE-----
```

Settings are validated with zod when the server starts; see `.env.example` for the full list. Then apply the migrations and, if you like, run the integration test against it:

```bash
npm run db:migrate -w @offstreet/db
npm run db:seed -w @offstreet/db       # replaces all data with the sample dataset
npm run test:integration -w @offstreet/db
```

TLS certificates are always verified; the CA setting exists so that a private CA can be trusted instead of turning verification off.

## Layout

- `apps/dashboard`: Next.js App Router admin UI. Talks to the API through a tRPC route handler at `/api/trpc`.
- `packages/api`: tRPC routers. Writes live in `src/commands`, reads in `src/queries`; both merge into one `appRouter`.
- `packages/domain`: shared types, the storage ports (`InvoicingReads`, `InvoicingWrites`), money helpers and the in-memory store.
- `packages/db`: Drizzle schema, SQL migrations in `drizzle/`, and the MySQL store that implements the ports.
- `packages/config`: shared TypeScript and ESLint settings.

## Quality

| Check                              | Command                                            | In CI                         |
| ---------------------------------- | -------------------------------------------------- | ----------------------------- |
| Formatting (Prettier)              | `npm run format:check` (fix with `npm run format`) | yes                           |
| Lint (ESLint, TypeScript rules)    | `npm run lint`                                     | yes                           |
| Types (`tsc --noEmit`, strict)     | `npm run typecheck`                                | yes                           |
| Unit and component tests (Vitest)  | `npm test`                                         | yes, with coverage            |
| Coverage (V8, summary per package) | `npm run coverage`                                 | yes                           |
| End-to-end (Playwright)            | `npm run build && npm run test:e2e`                | yes, own job, in-memory store |
| MySQL integration test             | `npm run test:integration -w @offstreet/db`        | no, needs a database          |
| Production build                   | `npm run build`                                    | yes                           |

GitHub Actions runs every check marked "yes" on each push and pull request. The end-to-end job runs the production build against the in-memory sample data with card payment off, so CI needs no database and no Stripe keys; locally Playwright uses the installed Chrome. Pull requests use the template in `.github/pull_request_template.md` and are merged only when CI is green.

## Docs

- [Architecture](docs/ARCHITECTURE.md): packages, request flow, commands and queries, money, tests.
- Decisions: [tRPC over REST](docs/adr/0001-trpc-over-rest.md), [Drizzle over Prisma](docs/adr/0002-drizzle-over-prisma.md), [money as integer cents](docs/adr/0003-money-as-integer-cents.md), [card payment confirmed on return, webhook optional](docs/adr/0004-card-payment-without-webhooks.md).
- Settings: [.env.example](.env.example).

## Build log

What was new to me on this build, and when each piece landed, is recorded here as the work happens.

### 30 Nov 2026

- Monorepo set up with npm workspaces and Turborepo. Turborepo is new to me: lint, typecheck, test and build run as cached tasks across the workspaces, and CI runs the same four.
- tRPC wired end to end, also new to me. The dashboard calls a `health` query through a Next.js route handler with the React Query integration and superjson, so a `Date` from the server arrives as a `Date` in the browser. The API package is split into commands (writes) and queries (reads) from the first commit.
- Vitest tests call the router directly with `createCaller` and through the same fetch adapter the route handler uses.
- Dashboard shell in Offstreet's admin style: side navigation (sections not built yet are shown as disabled, not linked), organisation switcher, mobile menu, and the invoices empty state. Mulish and IBM Plex Mono are self-hosted through `next/font`. A Vitest component test covers the navigation.
- CI was red from the first push: the lockfile had been written on Windows and missed the Linux native bindings Vitest needs (npm/cli#4828). Regenerated it from a clean tree; CI is green again and now also runs on `fix/` and `chore/` branches.
- MySQL schema with Drizzle ORM, both new to me: organisations, departments, ledger codes, reference codes, events, permits, invoices, invoice lines, a per-organisation invoice number counter and an activity log. Migrations are generated SQL committed under `packages/db/drizzle`, applied to a hosted MySQL 8.4 over verified TLS.
- The commands and queries split now reaches the context: query procedures only receive the read port, command procedures only the write port. The health query pings MySQL, and the dashboard falls back to an in-memory store when no database is configured.
- Project standards: Prettier with a shared config (checked in CI), environment validation with zod at startup (live Stripe keys are refused), V8 coverage per package, an architecture overview with a Mermaid diagram, three ADRs and a pull request template.
- Sample data: three invented organisations (a university's main and Moose Jaw campuses, and a regional hospital), 12 departments with ledger and reference codes, 6 events and 1,722 permits from 1 September to 29 November 2026. It is generated deterministically in `packages/domain`, so `db:seed` and the in-memory store hold identical data; the integration test checks the seeded totals match.
- Permit list: filter by department, reference code, period (last month by default, since invoicing is monthly), billing state and plate or confirmation number; filters live in the URL. Rows can be selected across pages, or every matching permit at once (capped at 2,000). The MySQL and in-memory stores run one shared contract test suite, so both answer every filter the same way.
- Invoice drafting, the first command with real rules: selected permits become draft invoices, one per department or one per ledger code, with a preview before anything is saved. External organisers are charged GST; internal departments are not. MySQL locks the selected permit rows (`SELECT ... FOR UPDATE`), and an integration test drafts two overlapping selections at once to prove only one wins. That test caught a real bug on the first run: availability was read with a plain SELECT, which under REPEATABLE READ saw a stale snapshot. Drafts get their invoice number only when sent, so discarded drafts leave no gaps (migration `0001`).
- Send, pay and void. Sending allocates the next number from a per-organisation, per-year counter locked with `SELECT ... FOR UPDATE`, dates the invoice in the organisation's calendar and stores the email in an outbox table (delivery is simulated; migration `0002`). A second race test sends two invoices at once: the first version deadlocked, because `INSERT IGNORE` on an existing counter row takes a shared lock; the counter is now locked before any insert, and a deadlock victim is retried. Invoices render to a paginated Letter-size PDF with pdf-lib, with a DRAFT or VOID mark where it applies. Voiding keeps the number and returns the permits to the billable list.
- Receivables aging (Reports): sent, unpaid invoices bucketed by days past due (current, 1 to 30, 31 to 60, 61 to 90, over 90), by department, with the overdue list oldest first and an as-of date for month-end positions. The bucketing is a pure domain function; the stores only return open invoices. The seed now replays a short invoicing history through the real commands (September bill-backs, some paid, one external organiser with GST), so the list and the report have data on day one; a history contract pins the same numbers in memory and in MySQL.
- Card payment for external organisers, new to me in this form (Stripe Checkout without relying on webhooks). Sent invoices to external organisers carry an unguessable pay link; the public pay page opens a test-mode Checkout Session for the exact total in CAD. On return the server retrieves the session from Stripe and marks the invoice paid, idempotently, recording the PaymentIntent id (migration `0003`). A signed `checkout.session.completed` webhook goes through the same code and stays off (503) until a signing secret is set. One real test-mode payment with card 4242 marked the volleyball club's invoice paid in MySQL.
- GL export: invoices sent or paid in a date range, one CSV row per invoice and ledger code (ledger code, department, invoice number, date, net, GST, total). Amounts are formatted from integer cents; GST is split across ledger codes by largest remainder so rows always add back to the invoice. Fields are RFC 4180 quoted and guarded against spreadsheet formula injection. The net per ledger code is summed in SQL.
- End-to-end tests with Playwright, in a separate CI job: filter and select permits then draft, send and open the PDF, mark an overdue invoice paid and check the aging report, and download the ledger export. They run the production build on the in-memory store with explicit dates, so they need no database, no Stripe and do not depend on today's date.
