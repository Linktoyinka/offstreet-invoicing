# 2. Drizzle ORM for MySQL, not Prisma

Date: 30 Nov 2026
Status: Accepted

## Context

Data lives in MySQL 8. The invoicing commands need real transactions with row locks: drafting an invoice must lock the selected permits and the per-organisation invoice number counter (`SELECT ... FOR UPDATE`) so two people cannot bill the same permit or get the same invoice number. The app runs on Vercel serverless functions, where cold start and bundle size matter.

## Decision

Use Drizzle ORM with the `mysql2` driver. The schema is TypeScript (`packages/db/src/schema.ts`); `drizzle-kit generate` writes SQL migrations to `packages/db/drizzle/`, which are committed and reviewed like code.

## Consequences

- Queries read like SQL, so locking reads, joins and aggregate queries for the aging report stay explicit.
- No separate query engine binary, which keeps serverless functions small.
- Migrations are plain SQL files in the repo, easy to review in a PR.
- Drizzle's relational query API is less mature than Prisma's; we use the SQL-like builder for anything non-trivial.
