# Glory Schools CLI — Product Scope and Permission Model v2

## Product direction

The CLI is a school-wide administration interface for Glory Schools, not an examination-only utility. It will have two user experiences backed by the same narrowly scoped application services:
1. A standalone `glory-schools` command-line tool for the proprietor and authorised staff.
2. An authenticated dashboard command centre for users who prefer a visual interface.

The initial rollout remains read-only until the read paths and authorization model are tested. This v2 scope explicitly plans a controlled write-capable phase, especially for proprietor-controlled school administration and fee operations. It does not itself authorize enabling writes against production.

## Module coverage

### School overview and reports
- Read dashboard summaries, enrolment totals, class summaries and operational reports.
- Export permitted reports to CSV/JSON/PDF.
- No unrestricted database exports.

### Students and admissions
- Search and view student profiles using only necessary fields.
- Review class placement and admission status.
- Planned controlled actions: create/update a student record, change class placement, archive a record. Require confirmation, field validation, duplicate checks, audit event and recoverable correction path.
- No bulk deletion.

### Classes and subjects
- List classes, subjects, class rosters and subject assignments.
- Planned controlled actions: create/update class and subject metadata, assign teachers, move students between classes. Require preview and confirmation.

### Fees and payments (priority module)
Read capabilities:
- View fee schedules, expected charges and outstanding balances.
- View payment ledger and receipts, filtered by student, class, date range and payment status.
- Produce class-by-class summaries: fully paid, partially paid (amount paid and balance), and owing.
- Reconcile totals and export printable reports.
- Never expose payment-provider secrets or full bank/card credentials.

Planned write capabilities:
- Create or revise a fee schedule only with proprietor-level authorization and a preview of affected classes/students.
- Record a cash/bank payment only with explicit confirmation, amount, date, payment method, reference and student identity.
- Issue/reprint a receipt.
- Reverse/correct a payment only through a compensating reversal entry; never silently overwrite or delete a posted payment.
- Do not initiate refunds, transfer funds, charge cards, or make external payment-provider calls in the initial write phase.
- Every financial mutation must be idempotent, transactionally safe, attributable to the signed-in actor, timestamped, and included in an immutable audit trail.
- Show a before/after preview and require a second confirmation for high-impact operations or bulk changes.

### Attendance
- Read daily attendance, class summaries and trends.
- Planned controlled actions: mark or correct attendance for a selected class/date with a preview and audit history.
- No silent bulk changes.

### Examinations and results
- Read exam sessions, papers, question text, options and answer keys for authorised roles.
- Flag missing options, duplicate questions, malformed keys and suspicious inconsistencies.
- Planned controlled actions: draft edits/replacements and publishing only through explicit review/confirmation; no silent answer-key changes.
- Result publication and grading changes require a separate permission and approval gate.

### Staff and users
- Read staff directory, role assignments and class allocations using data minimisation.
- Planned controlled actions: update permitted staff details and assignments.
- Account creation, password reset, role escalation and disabling accounts remain separate, high-risk workflows requiring re-authentication and explicit approval. Never reveal password hashes or secrets.

### Learning library and materials
- Search and view approved learning resources and metadata.
- Planned controlled actions: add/update/archive resources with file-type/size checks and review before publication.

### Notifications
- Read notification status and delivery summaries.
- Planned controlled actions: prepare and preview a message; sending SMS/email/push is a separate cost-bearing action requiring explicit confirmation and recipient-count/cost preview. No automatic bulk send.

### System health and audit
- Read application health, recent audit events, backup status and integration status where available.
- No arbitrary shell, SQL, filesystem, environment-variable or deployment commands.
- No production database/schema operations through the CLI.

## Permission model

- `ADMIN`: broad school administration within configured policy; sensitive financial, identity, security and publication actions still require step-up confirmation and audit.
- `MANAGER`: explicitly granted operational modules; no implicit access to financial reversals, user security, role escalation or system configuration.
- `REGISTRAR`: student/admissions operations only when granted.
- `ACCOUNTANT`: fee schedules, payment ledger and payment-entry workflows only when granted; cannot reverse posted payments without proprietor/admin approval.
- `TEACHER`: assigned-class attendance, class rosters and permitted learning/exam views.
- `LIBRARIAN`: library/materials workflows only.
- `STUDENT` and `PARENT`: self/linked records only through the normal app permission model; no administrative CLI access.

These are proposed defaults. Effective permissions must be derived server-side from the authenticated session and explicit policy, not from a role or user ID supplied by the CLI.

## Safe execution model for write operations

When the write phase is separately approved:
1. Validate the command and current actor permissions server-side.
2. Display a dry-run preview, including the exact records and financial totals affected.
3. Require explicit confirmation bound to a short-lived operation ID and a hash of the preview; changing the payload invalidates confirmation.
4. Require step-up authentication for financial reversals, fee schedule changes, role/security changes, exam publication and bulk actions.
5. Execute only the named business operation through a dedicated API; no generic SQL or arbitrary code execution.
6. Use database transactions, idempotency keys and immutable audit records.
7. Return a receipt/operation ID and a clear result; support read-only verification.
8. For financial corrections, append reversal/correction entries; never erase ledger history.

## CLI interaction examples (illustrative only)

Read:
- `glory-schools fees summary --class SS2 --term "First Term" --year 2026/2027`
- `glory-schools fees owing --class SS2 --format table`
- `glory-schools fees payments --student <student-id> --from 2026-09-01 --to 2026-11-30`
- `glory-schools exams audit --class SS2 --subject "English Language"`
- `glory-schools attendance summary --class Primary 5 --date 2026-11-15`
- `glory-schools students search --query "..." `

Future write examples (disabled until separately approved):
- `glory-schools fees record-payment --student <student-id> --amount 5000 --method cash --dry-run`
- `glory-schools fees record-payment --operation <preview-id> --confirm`
- `glory-schools attendance mark --class <class-id> --date <date> --dry-run`

The tool must reject write commands while write mode is disabled, even if a user passes `--confirm`.

## Security and privacy

- No direct Neon connection or database credentials in the CLI.
- All application requests go through authenticated HTTPS endpoints.
- Every endpoint explicitly invokes Auth.js `auth()`; API routes are not covered by the existing middleware matcher.
- No arbitrary shell, SQL, raw query, file access, or generic command runner.
- No secrets, password hashes, session tokens, OTP/TOTP secrets, recovery codes, or unnecessary parent contacts in output.
- Default output masks sensitive identifiers; full details require a role-authorised view.
- Apply rate limits, pagination caps, no-store cache headers, input validation, structured logs and audit records.
- The dashboard command centre must not execute arbitrary terminal commands.

## Rollout sequence

1. Read-only API foundation and CLI authentication design.
2. Read-only modules: fees, exams, students, attendance, reports and school overview.
3. Dashboard command centre using the same APIs and permission policy.
4. Automated tests using synthetic data and a separate non-production database.
5. Separate approval for controlled write operations, beginning with carefully scoped fee payment recording and attendance corrections.
6. Security review, user acceptance testing and explicit production deployment approval.

## Current authorization boundary

This document expands the intended product scope. Current implementation remains documentation-only and read-only. It does not authorize production data access, schema changes, creation of API credentials/secrets, payment operations, SMS/email sending, deployment, or write-capable APIs. Those require separate explicit approval after the design, authentication and test plan are reviewed.
