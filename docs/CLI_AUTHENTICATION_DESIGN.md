# Glory Schools CLI Authentication Design

Status: proposed implementation for the development branch; no production credentials or schema changes.

## Goal

Allow the standalone `glory` CLI to call the existing authenticated HTTPS read APIs without giving the CLI direct Neon credentials, creating a second password database, or requiring a new production database table.

## Proposed flow

1. A permitted staff member signs in to the existing Glory Schools dashboard using the normal Auth.js flow and any configured second factor.
2. A dashboard-only action requests a short-lived CLI token from `POST /api/cli/v1/token`.
3. The token is encrypted/signed server-side using the existing Auth.js secret and a dedicated CLI salt, with a dedicated issuer, audience, token-use claim and read-only scope. Target lifetime: 10 minutes.
4. The dashboard displays the token once and warns the user not to share it.
5. The CLI accepts the token through a hidden terminal prompt and stores it only in the user's local configuration with owner-only file permissions. It sends the token in an HTTPS Authorization Bearer header.
6. The API validates the token and then re-reads the user's current role, active state and temporary-password status from the application database on every request. This means disabling an account or changing its role takes effect immediately, rather than waiting for token expiry.
7. Each endpoint still enforces its own role allowlist. The bearer token grants no write scope.

## Safety properties

- No database schema migration or new persistent token table is needed.
- No direct database URL, password hash, TOTP secret or other credential is sent to the CLI.
- Tokens expire quickly and are not refresh tokens.
- Token generation requires an already-authenticated dashboard session and same-origin request.
- Token responses use no-store headers and are displayed only once.
- Tokens are not written to shell history or printed by CLI commands.
- Lost tokens expire within 10 minutes; account disablement or role changes invalidate access immediately.
- All API endpoints remain GET-only/read-only in this phase. No payment recording, reversal, deletion or other write scope is included.

## Initial role coverage

The token-generation action may be offered to ADMIN, MANAGER, REGISTRAR, ACCOUNTANT and LIBRARIAN accounts. Each API route independently checks whether the role is allowed. TEACHER access remains disabled until assigned-class filtering is implemented. STUDENT and PARENT roles are not eligible for the initial school-wide CLI.

## Required verification before production

- Verify Auth.js JWT encode/decode compatibility with the repository's installed NextAuth version.
- Test token expiry, wrong issuer/audience, wrong token-use claim, tampering, missing secret and disabled/role-changed users.
- Test that a token cannot access a route outside its role allowlist.
- Test CSRF/origin checks and no-store response headers.
- Never place the token in logs, URLs, analytics or error messages.


## Implemented development-branch pieces

- `POST /api/cli/v1/token` requires a same-origin request and an existing signed-in dashboard session.
- `/cli` is a protected page for eligible staff to generate and copy a temporary token.
- The shared API guard accepts a bearer token, verifies its Auth.js encrypted token claims, then re-checks the current user account and role in the database.
- The token route and token responses are marked no-store.
- The CLI token route is still read-only; all module endpoints retain their own role checks.

The standalone command-line client and full token security test suite are still to be completed. The page and token endpoint are on the development branch only and are not available in production.
