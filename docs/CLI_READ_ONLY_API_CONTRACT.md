# Glory Schools CLI — Read-Only API Contract (Draft v1)

## Purpose

This contract defines the first vertical slice for the standalone `glory-schools` CLI and the dashboard command centre: administrator/manager examination-paper inspection. It is documentation only; no API route or executable code is added by this document.

## Security boundary

- Every route must call the application's Auth.js `auth()` server-side. The middleware matcher excludes `/api`, so middleware protection alone is insufficient.
- For this first examination-audit slice, allow only `ADMIN` and `MANAGER`. Reject missing sessions with HTTP 401 and other roles with HTTP 403.
- Do not accept a role, actor ID, or school scope from query parameters or request bodies.
- Use Prisma read operations only. Do not use raw SQL, mutations, transactions that write, or database credentials in the CLI.
- Set `Cache-Control: no-store`; cap page size and validate every query parameter.
- Return a stable, explicit field allowlist. Never serialize Prisma model objects directly.
- Do not return student records, student results, user credentials, parent contacts, OTP/TOTP data, session tokens, or recovery codes.
- All endpoints must fail closed if authentication or authorization cannot be established.

## Proposed endpoints

### 1. `GET /api/cli/v1/exams`

Purpose: list examination sessions available for audit.

Query parameters:
- `q` (optional, max 100 characters): case-insensitive search over exam name.
- `page` (optional, default 1; positive integer).
- `pageSize` (optional, default 20; maximum 50).

Response:
```json
{
  "data": [
    {
      "id": "exam-id",
      "name": "First Term Examination",
      "type": "FINAL",
      "isPublished": true,
      "startDate": "2026-11-01T00:00:00.000Z",
      "endDate": "2026-11-15T00:00:00.000Z",
      "academicYear": "2026/2027",
      "term": "First Term",
      "paperCount": 12,
      "questionCount": 420
    }
  ],
  "page": 1,
  "pageSize": 20,
  "total": 1
}
```

Only return the listed fields. Counts must be derived with read-only aggregate/count queries.

### 2. `GET /api/cli/v1/exams/{examId}/papers`

Purpose: retrieve question papers for an authorised examination audit.

Query parameters:
- `classId` (optional).
- `subjectId` (optional).
- `page` (optional, default 1).
- `pageSize` (optional, default 20; maximum 50 papers).

Response:
```json
{
  "exam": { "id": "exam-id", "name": "First Term Examination" },
  "data": [
    {
      "class": { "id": "class-id", "name": "SS2" },
      "subject": { "id": "subject-id", "name": "English Language", "code": "ENG" },
      "sections": [
        {
          "name": "OBJECTIVE",
          "questions": [
            {
              "id": "question-id",
              "number": 1,
              "questionText": "Example question?",
              "options": {
                "A": "Option A",
                "B": "Option B",
                "C": "Option C",
                "D": "Option D"
              },
              "correctAnswer": "B",
              "marks": 1
            }
          ]
        }
      ]
    }
  ],
  "page": 1,
  "pageSize": 20,
  "total": 1
}
```

Rules:
- Group papers by class and subject; preserve question number ordering.
- Return nullable options and answer keys as explicit nulls where absent; do not invent missing values.
- Include `markingGuide` only in a separately reviewed admin-only response contract if it is needed for the audit workflow.
- Do not expose replacement backups or deleted/original question versions through this endpoint. Replacement-batch metadata may be added later as a separate, narrowly scoped read endpoint after its semantics are verified.
- Validate that `examId`, `classId`, and `subjectId` are valid IDs and that selected class/subject filters actually belong to the requested exam's question set.

## CLI command mapping

Initial read-only commands:
- `glory-schools exams list --json`
- `glory-schools exams papers <exam-id> [--class-id ID] [--subject-id ID] --json`

The CLI must not include commands for importing, replacing, editing, deleting, publishing, grading, or changing answer keys.

## Error contract

Return JSON errors with stable codes:
- `UNAUTHENTICATED` — HTTP 401.
- `FORBIDDEN` — HTTP 403.
- `NOT_FOUND` — HTTP 404.
- `INVALID_QUERY` — HTTP 400.
- `INTERNAL_ERROR` — HTTP 500 with no stack trace or secret details.

Example:
```json
{ "error": { "code": "FORBIDDEN", "message": "You are not permitted to use this endpoint." } }
```

## Required tests before implementation is accepted

1. Unauthenticated request returns 401.
2. TEACHER, STAFF, STUDENT, PARENT, LIBRARIAN, ACCOUNTANT and REGISTRAR return 403.
3. ADMIN and MANAGER can read only the allowlisted fields.
4. Invalid IDs, oversized page sizes, malformed page values and invalid filters are rejected.
5. Empty and partially populated papers serialize safely without losing ordering.
6. Tests assert that no create/update/delete/upsert/deleteMany/updateMany/raw-write method is invoked.
7. Responses include `Cache-Control: no-store`.
8. Tests use synthetic fixtures or a separate non-production database only.

## Approval and implementation status

This is a draft contract for review on the development branch. It does not authorise production data access, credentials/tokens, database changes, deployment, or any write-capable feature. Implementing authenticated CLI access outside an existing browser session will require a separately reviewed authentication method; do not create a long-lived API token or production secret without explicit approval.


---

## Implementation addendum (development branch, 15 November 2026)

The initial contract above described the first proposed examination-only slice. The implementation has since expanded. This addendum supersedes conflicting statements in the draft above.

### Implemented read endpoints

- `GET /api/cli/v1/exams` — paginated examination sessions.
- `GET /api/cli/v1/exams/{examId}/papers` — question papers grouped by class and subject.
- `GET /api/cli/v1/students` — limited student directory fields.
- `GET /api/cli/v1/classes` — classes, enrolment counts and subjects.
- `GET /api/cli/v1/attendance` — student attendance rows and status totals.
- `GET /api/cli/v1/fees/invoices` — invoices, balances and receipt metadata.

All routes are read-only, explicitly select response fields, use no-store headers and apply role checks in the route helper. Teacher access is not enabled until assigned-class scoping is implemented.

### Authentication

- Dashboard users can visit `/cli` and generate a 10-minute Auth.js-encrypted bearer token.
- Token generation requires a same-origin POST and a current signed-in eligible staff account.
- API bearer requests validate token claims and re-check the staff account's current active state, temporary-password status and role on every request.
- Token roles do not override endpoint-specific role allowlists.
- The Python CLI stores the token in a local owner-only config file and never follows HTTP redirects.

### Standalone client

The Python package is under `cli/`, installs a `glory` command, and currently supports read-only commands for exams, papers, students, classes, attendance and fees. See `cli/README.md`.

### Remaining acceptance gates

The implementation is still on the development branch. It is not approved for production release until the latest GitHub Actions and Vercel preview checks pass, token security and route-level tests are added, and the dashboard command centre is completed and reviewed.
