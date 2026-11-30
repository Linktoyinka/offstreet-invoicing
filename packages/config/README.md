# @offstreet/config

Shared TypeScript and ESLint settings for the workspace.

- `tsconfig/base.json`: strict settings every package starts from.
- `tsconfig/library.json`: Node packages (`packages/api`, `packages/db`).
- `tsconfig/nextjs.json`: the Next.js dashboard.
- `eslint/base`: TypeScript rules for every package.
- `eslint/next`: base rules plus Next.js and React hooks rules.
- `prettier.json`: formatting, used by the root `prettier` key.
