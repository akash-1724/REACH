# Tasks

## 1. Persistence and operator approval

- [x] 1.1 Add migrations for approvals, links, browser attempts and operator events; verify upgrade on a disposable database preserves legacy accounts, session records and record scope membership.
- [x] 1.2 Add host-restricted approval, cancellation and revocation commands and document usage without passing addresses or secrets on the command line. Verify operator authentication, approval expiry, duplicate-link rejection, event redaction and atomic session revocation.

## 2. Google callback and enrollment

- [x] 2.1 Integrate Google OIDC with explicit opt-in and external configuration; document exact loopback registration and verify the disabled and incomplete configuration cases preserve password sign-in.
- [x] 2.2 Implement start and callback handling with one-time browser-bound attempts. Verify missing, wrong, expired and replayed state, invalid provider claims, cancellation, provider failures and log redaction with synthetic fixtures.
- [x] 2.3 Complete enrollment only for the authenticated account matching the approval and verified address; verify wrong-account, duplicate, cancelled, expired and concurrent attempts do not mutate unrelated accounts or scopes.
- [x] 2.4 Reuse REACH browser session issuance for linked sign-in. Test successful sign-in and equivalent permissions for all seven roles, scoped coordinator access, unlinked and disabled users, and revocation or account changes racing callback completion.

## 3. Dashboard and integration

- [x] 3.1 Add the optional Google entry point and a signed-in enrollment control. Verify keyboard operation and clear success, cancellation and failure states while preserving password sign-in.
- [x] 3.2 Run Chromium journeys with the synthetic provider backed by the local API and disposable PostgreSQL, including both sign-in methods, enrollment, role and scope preservation, logout and link revocation.
- [x] 3.3 Run backend and dashboard regressions, production build and strict OpenSpec validation. Record any separately authorised real-Google loopback smoke test, or mark it unverified if the client or approved accounts are unavailable.
