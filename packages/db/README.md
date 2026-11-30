# @offstreet/db

Placeholder for the MySQL layer. Nothing here runs yet.

Planned contents, landing with the schema work:

- Schema and migrations for organisations, departments, ledger codes, permits, events and invoices.
- A seed script with realistic campus sample data.
- Repository functions that `packages/api` calls: command handlers write through them, query handlers read through them. Procedures never build SQL themselves.

Until then, the API health query reports the database as `not_configured`.
