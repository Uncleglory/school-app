# Glory Schools CLI — Additional Read API Routes

Status: development branch only; read-only API work in progress.

## Student directory

`GET /api/cli/v1/students`

Allowed server-authenticated roles: `ADMIN`, `MANAGER`, `REGISTRAR`.

Query parameters:
- `q`: optional search across admission number and student name (maximum 100 characters).
- `classId`: optional class filter.
- `status`: optional `ACTIVE`, `GRADUATED`, `TRANSFERRED`, `SUSPENDED`, or `WITHDRAWN`.
- `page`: positive integer, default 1.
- `pageSize`: integer 1–50, default 20.

Returned fields are restricted to admission number, student name, gender, status, admission date, and class identity/name/level. The endpoint intentionally excludes date of birth, address, parent/guardian contact information, photographs, user accounts and credentials.

## Fees and invoices

`GET /api/cli/v1/fees/invoices`

Allowed server-authenticated roles: `ADMIN`, `ACCOUNTANT`. The Manager role is excluded, consistent with the existing application permission boundary for fees.

Query parameters:
- `q`: optional search by invoice number, admission number or student name (maximum 100 characters).
- `classId`: optional class filter.
- `status`: optional `UNPAID`, `PARTIALLY_PAID`, `PAID`, `OVERDUE`, or `WAIVED`.
- `page`: positive integer, default 1.
- `pageSize`: integer 1–50, default 20.

Returned data includes invoice amount, amount paid, calculated balance, status, due/issue dates, student name/admission number/class, and payment receipt number, amount, method, reference and paid date. Decimal currency values are serialized as strings to avoid floating-point rounding.

This endpoint is strictly read-only. It cannot create, edit, reverse, delete or reconcile payment records. No payment write workflow is enabled by these routes.

## Shared security rules

- Auth.js session is checked inside every route; middleware exclusion for `/api` means middleware alone is not sufficient.
- A user who must change a temporary password is denied access until that requirement is satisfied.
- Role permissions are checked server-side using the role stored in the authenticated session.
- Pagination is bounded and validated; all responses are `no-store`.
- No direct Neon credentials or raw SQL are exposed to the CLI.
- All endpoints use explicit Prisma select lists; no whole model objects are returned.
- Production student and financial records have not been modified by this work.
