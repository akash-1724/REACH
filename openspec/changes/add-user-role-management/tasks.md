# Tasks

Scope and acceptance: [proposal.md](proposal.md), [design.md](design.md) and [user-role-management delta](specs/user-role-management/spec.md). All tests use synthetic data on loopback. The four foundation security tasks remain open and are not prerequisites for these functional tasks.

## 1. Account schema and shared policy

- [x] 1.1 Add the Alembic revision and account display name/timestamps; maintain version and modification time on substantive identity writes. Use PostgreSQL Pytest to verify fresh and legacy upgrade, downgrade/re-upgrade, legacy unknown timestamps, existing session preservation and timestamp/version behavior. Document metadata loss on downgrade.
- [x] 1.2 Extend current permission mapping and share transaction-safe account operations across CLI and browser callers without replacing CLI authorization. With PostgreSQL Pytest, demonstrate an observed overlap across CLI/API administrative changes and verify stale authority, self-change rejection and last-active-administrator protection.

## 2. Versioned management and profile APIs

- [x] 2.1 Add administrator directory/detail endpoints and safe DTOs. Test authorized access, literal username/display-name search, combined filters, deterministic sorting/pagination, bounded input, unknown timestamps and non-disclosure of credentials. Verify 401/403 for direct unauthenticated and unauthorized requests.
- [x] 2.2 Add account creation and profile-edit endpoints using shared provisioning and profile validation. Test success, canonical duplicate conflicts, invalid role and field rejection, correct timestamps and stale versions, wrong Origin, and no revocation from profile-only edits.
- [x] 2.3 Add explicit administrator role, status and password-reset actions. Test all seven role assignments, invalid and unauthorized changes, last-administrator conflict, lost grants after fresh sign-in, revoke-on-change/reset, no restoration of sessions on reactivation, no secret reflection and disabled accounts staying disabled after reset.
- [x] 2.4 Add self-profile read/update and retain the existing password-change endpoint. Test own-profile changes and stale versions, reject caller-supplied privilege fields, verify failed current-password checks and successful forced reauthentication with revocation, and document account/profile contracts and CLI-only bootstrap in the README upon implementation.

## 3. Dashboard workflows

- [x] 3.1 Add the responsive authenticated shell with sidebar, header, user menu and logout using existing React/shadcn/ui components. Use Vitest to verify current-grant navigation, protected deep links, unavailable/expired sessions, logout success/failure and absence of operational placeholders.
- [x] 3.2 Add administrator directory and account detail/create/edit screens with role/status filters, sorting, paging, timestamps and validation. Verify query state plus loading, empty, success, conflict/reload and error states with Vitest.
- [x] 3.3 Add role/status/reset dialogs and self-service profile and password forms. Verify target/action confirmation, cancellation without mutation, pending feedback, password field cleanup and reauthentication with Vitest. Document local dashboard workflows and synthetic credential handoff in the README upon implementation.

## 4. Integrated functional verification

- [x] 4.1 Extend the disposable PostgreSQL Playwright harness to test administrator creation, duplicate rejection, profile edits, role changes, activation/deactivation, reset and revoked-cookie rejection. Verify ordinary-user and signed-out navigation/direct access, self-profile/password change and administrator protections across the real API and dashboard.
- [x] 4.2 Run PostgreSQL-backed Pytest, Vitest, Chromium Playwright, dashboard production build and `openspec validate add-user-role-management --strict` in `C:/Projects/REACH`. Record dates, counts, limits and outstanding foundation controls in the README; do not mark deferred controls satisfied or enable LAN use.
