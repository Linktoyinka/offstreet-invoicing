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

## Build log
What was new to me on this build, and when each piece landed, is recorded here as the work happens.
