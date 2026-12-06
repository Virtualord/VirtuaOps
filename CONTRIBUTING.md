# Contributing to VirtuaOps

## Workflow

1. Branch from an up-to-date `main`: `feat/...`, `fix/...`, `ai/...`, `ui/...`, `chore/...`, `docs/...`, `test/...`.
2. Keep changes focused. Do not mix refactors with feature work.
3. Implement tests for new behavior, especially tenant isolation and approval side effects.
4. Run the full checks below.
5. Commit with Conventional Commits.
6. Open a pull request using the template; include screenshots for UI changes and security notes.
7. Merge only after CI is green and review is complete.

## Setup

```bash
pnpm install
cp .env.example .env
pnpm services:up        # or: docker compose up -d postgres redis
pnpm db:generate
pnpm db:migrate
pnpm db:seed
pnpm dev
```

## Checks

```bash
pnpm format:check
pnpm lint
pnpm typecheck
pnpm test
pnpm build
```

For UI changes, also verify:

- 1440×900, 1024×768, 375×812.
- Keyboard-only navigation and visible focus.
- `prefers-reduced-motion`.
- Loading, empty, error and long-content states.
- No layout shift when data arrives.
- A Playwright screenshot or short recording in the PR.

## Commits

Format: `type(scope): concise description`

Examples:

```text
feat(ticket): add assignment with optimistic concurrency
fix(auth): revoke token family on refresh reuse
test(tenant): cover shipment isolation
docs(ai): document approval resumption
```

Allowed types: `feat`, `fix`, `refactor`, `perf`, `test`, `docs`, `style`, `build`, `ci`, `chore`, `revert`.

The pre-commit hook runs lint-staged. The commit-msg hook runs Commitlint. Do not bypass hooks except to diagnose them.

## Database changes

- Add an explicit migration; never edit an applied migration.
- Include indexes for every new organization-scoped access path.
- Document destructive changes and backfill strategy in the PR.
- Do not run destructive commands against data you did not create.

## Security

- Never commit secrets, tokens, customer data, or provider payloads.
- Do not add `NEXT_PUBLIC` secrets.
- New tools and AI actions require: Zod input schema, permission check, tenant scope, audit event and idempotency consideration.
- New organization-owned models require tenant isolation tests.

## Code style

- Strict TypeScript. Avoid `any`; validate external data at boundaries.
- Feature modules own routes, controllers, services, schemas and tests.
- Use the shared error types and API envelope.
- Prefer small functions with explicit error handling over broad catch blocks.
- No console logging in application code; use the structured logger.
