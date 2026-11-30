# Architecture

Offstreet Invoicing turns permits into department invoices. This page explains how the code is laid out and how a request moves through it.

## Packages

| Package           | What it holds                                                                                                                                                                                               | Depends on            |
| ----------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------- |
| `apps/dashboard`  | Next.js App Router admin UI, the `/api/trpc` route handler, and the server-side wiring that picks a store                                                                                                   | `api`, `db`, `domain` |
| `packages/api`    | tRPC routers. `src/queries` (reads) and `src/commands` (writes), merged into one `appRouter`                                                                                                                | `domain`              |
| `packages/domain` | Types, storage ports (`InvoicingReads`, `InvoicingWrites`), pure business rules (money, invoice grouping, the send/pay/void lifecycle, aging buckets), the sample data and history, and the in-memory store | nothing               |
| `packages/db`     | Drizzle schema, SQL migrations, the MySQL store that implements the ports, seed and migrate scripts                                                                                                         | `domain`              |
| `packages/config` | Shared TypeScript, ESLint, Prettier and Vitest coverage settings                                                                                                                                            | nothing               |

`api` never imports `db`. The API only knows the ports; the dashboard decides at startup which implementation to hand it. That keeps every router testable without a database.

## Request flow

```mermaid
flowchart LR
  UI["Dashboard page<br/>(React + React Query)"] -->|"typed tRPC call<br/>superjson over HTTP"| RH["/api/trpc<br/>route handler"]
  RH --> CTX["createContext<br/>reads, writes, clock"]
  CTX --> Q["queries/*<br/>read-only"]
  CTX --> C["commands/*<br/>validate, change, return"]
  Q --> R["InvoicingReads port"]
  C --> W["InvoicingWrites port"]
  R --> MY[("MySQL store<br/>Drizzle + mysql2")]
  W --> MY
  R -.tests and no-DB runs.-> MEM["In-memory store"]
  W -.-> MEM
```

1. A page calls `trpc.<procedure>` through React Query. Inputs and outputs are typed from the router; `Date` values survive the trip because of superjson.
2. The route handler builds a context: the read port, the write port and a clock. The clock is injected so due dates and aging buckets can be tested at a fixed moment.
3. A query procedure gets only the read port. A command procedure validates its input with zod, calls the write port, and returns just what the screen needs to refresh.
4. The MySQL store runs the SQL. Commands that must not race (drafting an invoice from permits, allocating invoice numbers) run in one transaction with `SELECT ... FOR UPDATE` on the rows they change.

## Why commands and queries are split

Invoicing has a few writes that must be careful (lock permits, number invoices, move status from draft to sent to paid) and many reads that must be fast and flexible (filtered permit lists, invoice lists, the aging report). Keeping them apart means:

- Read code can join and aggregate freely without worrying about invariants.
- Every state change goes through one small, named command that is easy to review and test.
- If reads ever need their own replica or cache, the boundary already exists.

## Money

All amounts are integer cents, and tax rates are integer basis points (`500` is 5%). Tax is calculated once per invoice in `calculateTotals` and rounded half up. Values are formatted as dollars only in the UI and the PDF. See [ADR 3](adr/0003-money-as-integer-cents.md).

## Time

DATETIME columns store UTC and the pool connects with time zone `Z`. Dates that appear on paper (issue date, due date, service date) are DATE columns in the organisation's own time zone, America/Regina for the sample campuses.

## Tests

| Layer                          | Runs                                                 | Uses                                                                                                                      |
| ------------------------------ | ---------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| Domain rules                   | `npm test`                                           | Plain functions                                                                                                           |
| Routers (commands and queries) | `npm test`                                           | `createCaller` with the in-memory store and a fixed clock                                                                 |
| HTTP wire format               | `npm test`                                           | The same fetch adapter the route handler uses                                                                             |
| UI components                  | `npm test`                                           | Vitest, Testing Library, jsdom                                                                                            |
| Whole app in a browser         | `npm run test:e2e` after `npm run build`, own CI job | Playwright on the production build and the in-memory store: drafting, sending with PDF, payment with aging, ledger export |
| MySQL store                    | `npm run test:integration -w @offstreet/db`, opt-in  | The real database from `DATABASE_URL`; skipped when it is not set, so CI needs no secrets                                 |

Coverage is collected with `npm run coverage` (V8).

## Shared contract tests

Every storage behaviour is written once as a contract in `packages/domain/src/testing` (reads, writes, lifecycle, sample history) and run twice: against the in-memory store in `npm test`, and against MySQL in the opt-in integration test. The MySQL runs also include two race tests, overlapping drafts and simultaneous sends, which each caught a real locking bug before it shipped.

## Configuration

Settings come from the environment and are validated with zod when the server starts (`apps/dashboard/src/instrumentation.ts`). A bad value stops the boot with the name of the key, never its value. Everything is optional: without `DATABASE_URL` the app uses the in-memory store, and Stripe keys must be test-mode keys. See `.env.example`.

## Decisions

- [ADR 1: tRPC over REST](adr/0001-trpc-over-rest.md)
- [ADR 2: Drizzle over Prisma for MySQL](adr/0002-drizzle-over-prisma.md)
- [ADR 3: Money as integer cents](adr/0003-money-as-integer-cents.md)
- [ADR 4: Card payment confirmed on return, webhook optional](adr/0004-card-payment-without-webhooks.md)
