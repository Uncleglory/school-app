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


## Class directory

`GET /api/cli/v1/classes`

Allowed roles: `ADMIN`, `MANAGER`, `REGISTRAR`. Supports bounded pagination and optional name/level search. Returns class name, level, capacity, enrolment count, subject count and subject names/codes.

## Student attendance

`GET /api/cli/v1/attendance`

Allowed roles: `ADMIN`, `MANAGER`, `REGISTRAR`. Supports bounded pagination, optional class filter, and optional paired `from` and `to` dates in `YYYY-MM-DD` format (supply both or omit both). Date ranges are limited to 31 calendar days. Returns student admission number/name/class, attendance date and status, plus status totals across the complete filtered result set. Student notes and staff attendance details are not exposed.

## Summary semantics

Fee and attendance summary counts are calculated across the complete filtered result set, not merely the current page. The page itself remains bounded to the requested page size.
