# Glory Schools CLI-Anything Integration Plan

## Status and scope

- Target repository: `UncleGlory/school-app`
- Base branch: `main`
- Development branch: `feature/glory-schools-cli-anything`
- Integration shape: both (standalone CLI and administrator dashboard command centre)
- Initial permission mode: read-only
- Production database writes: prohibited
- Production schema changes: prohibited
- Production deployment: prohibited without separate explicit approval

This document records the approved implementation plan. It does not authorize production changes.

## 1. Current application baseline

The repository currently uses Next.js 15, TypeScript, Auth.js, Prisma and PostgreSQL. Existing school domains include students, classes, attendance, fees/payments, teaching materials, library, examinations/results, notifications and work management. The examination schema includes question replacement batch and backup models.

The implementation must preserve existing application routes, role checks, Prisma models, production records and environment configuration.

## 2. Integration architecture

### A. Standalone CLI

Create a separately packaged Python CLI named `glory-schools` (proposed command name; confirm package naming before release). It will communicate with the school application's authenticated, versioned API over HTTPS. It must not connect directly to Neon or read production environment secrets.

Initial command groups (read-only):

- `students`: list/search permitted student records, with minimal fields.
- `exams`: list papers and retrieve question/answer-key data for authorised audit workflows.
- `fees`: read fee summaries and outstanding balances, with strict role checks and minimal personal data.
- `attendance`: retrieve authorised attendance summaries.
- `reports`: generate local reports from API responses.
- `system`: show CLI version, API health and authenticated identity/role (no secrets).

All machine-readable commands should support stable JSON output, predictable exit codes, pagination, bounded result sizes and explicit errors.

### B. Dashboard command centre

Add an administrator-only command-centre interface to the existing dashboard. The UI should call narrowly scoped Next.js server/API handlers; it must not execute arbitrary shell commands in the web process.

Initial functions: command catalogue, guided read-only queries, execution history, result preview and export of permitted reports. The dashboard must never expose a generic terminal.

### C. API boundary

Expose only purpose-built read endpoints. Reuse the application's existing Auth.js session and server-side authorization patterns. Enforce least privilege on the server for every request; never trust a role, user ID or school scope supplied by the CLI client.

Use response schemas and field allowlists. Avoid returning password hashes, OTP/TOTP secrets, recovery codes, session tokens, parent contact details unless strictly necessary and authorised, or other sensitive fields.

## 3. CLI-Anything use

Use the official HKUDS/CLI-Anything methodology/plugin to analyse the Glory Schools codebase and generate/refine a harness. Treat the generated harness as a development aid and review its output before adoption. CLI-Anything itself is not a substitute for the application's authentication, authorization or API security design.

The generated CLI must use the school app's API contract rather than infer direct database access from Prisma models.

## 4. Read-only enforcement

- No database connection string or Neon credentials in the CLI package.
- No Prisma write methods in CLI-facing API handlers.
- No create/update/delete/import/replace/publish/payment/attendance-marking commands.
- No arbitrary SQL, shell, filesystem traversal or command execution exposed to users or agents.
- Use a dedicated read-only API identity or token scope where feasible; otherwise rely on existing authenticated user sessions and server-side role authorization.
- Log actor, command, timestamp, request ID, target resource category and outcome; do not log secrets or unnecessary personal data.
- Apply rate limits, pagination limits, timeouts and audit-friendly request IDs.
- Return only the minimum data needed for the requested task.

## 5. Development and testing sequence

1. Confirm repository baseline and branch isolation.
2. Review existing Auth.js session, role authorization, API route and server-action patterns.
3. Define API contracts and command catalogue before implementing handlers.
4. Build the CLI package with mocked API fixtures first.
5. Add read-only API endpoints with schema validation and authorization tests.
6. Build the administrator dashboard against those endpoints.
7. Test with synthetic fixtures and a separate non-production database/environment only.
8. Verify no production environment variables, database writes, schema changes or deployment actions occurred.
9. Present code changes, tests, limitations and a deployment proposal for owner review.

## 6. Acceptance criteria

- CLI installation and `--help` work in a documented development environment.
- JSON output is valid and stable for supported commands.
- Unauthenticated requests are rejected.
- Non-admin users cannot access administrator-only functions.
- Each API endpoint enforces role and field-level restrictions server-side.
- Tests prove no mutation route or database write is reachable from the CLI.
- No production database connection or credentials are bundled in the CLI.
- Dashboard has no arbitrary shell/terminal execution.
- Existing application test suite and build pass in development.
- No deployment or production data changes occur without separate approval.

## 7. Explicitly out of scope until separately approved

- Writing or deleting student, staff, parent, fee, attendance, result or exam records.
- Applying question replacements or changing answer keys.
- Database migrations, `prisma db push`, seeding or production SQL.
- Production environment-variable changes.
- Vercel production deployment, alias promotion or DNS changes.
- Enabling autonomous agents to execute unrestricted commands.

## 8. Approval gates

The owner must separately approve:
1. Any write-capable command or API.
2. Any use of production data beyond already-authorised read access.
3. Any production database or schema operation.
4. Any deployment to production.

Until then, all implementation and validation remain confined to the development branch and synthetic/non-production data.
