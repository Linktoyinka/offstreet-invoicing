# 1. tRPC between the dashboard and the API, not REST

Date: 30 Nov 2026
Status: Accepted

## Context

The dashboard and the API live in the same monorepo, are written in TypeScript and deploy together on Vercel. Offstreet's own stack uses tRPC end to end. Invoicing has many small, typed operations (filter permits, draft invoices, send, mark paid) whose inputs change often while the feature is young.

## Decision

Expose the API as a tRPC router (`packages/api`) served through one Next.js route handler at `/api/trpc`. The dashboard uses the typed client with the TanStack React Query integration. superjson carries `Date` values across the wire.

## Consequences

- Input and output types flow from the router to the UI with no generated client and no hand-written DTOs. Renaming a field breaks the build, not production.
- Inputs are validated with zod at the procedure boundary.
- The API is not a public, language-neutral contract. If external systems need it (an ERP pulling invoices, for example), a small REST or OpenAPI layer can be added over the same command and query handlers.
