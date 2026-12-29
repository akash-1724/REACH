# Tasks

## 1. Design system and public entry

- [x] 1.1 Establish the REACH palette, Inter typography with a local fallback, spacing, focus, and labelled status treatments in the shared theme and UI primitives. Verify the specified desktop dimensions, text contrast, and existing dark-mode readability in the browser.
- [x] 1.2 Add the welcome page and restyle the two-column login around the existing authentication client. Cover signed-out entry, keyboard submission, field validation, invalid credentials, unavailable service, and active-session redirects with focused UI tests. Document `/` and `/login` in the dashboard setup instructions.

## 2. Authenticated shell and routing

- [x] 2.1 Add a shared route and permission map for canonical destinations and legacy aliases. Cover permission precedence, signed-out deep links, query/fragment and ID preservation, denied direct links, and expired sessions in route tests using server-shaped principals.
- [x] 2.2 Integrate the desktop sidebar with expanded and collapsed states, mobile drawer, current page and breadcrumbs, and accessible account controls with direct sign-out. Verify keyboard and focus behavior, visible active states, narrow layout, and absence of unsupported destinations or actions.
- [x] 2.3 Add the readiness indicator using the existing API contract. Verify initial checking, malformed or failed responses, timeouts, last confirmed timestamp, retry and recovery, background polling behavior, and independence from authentication.

## 3. Existing workflows

- [x] 3.1 Move the identity and permissions overview and live incident views into the permitted shell routes. Verify that the overview shows no invented operational aggregates and that incident scope, detail links, original report/history, distinct statuses, and synthetic SOS receipt and retry behavior survive the routing change.
- [x] 3.2 Integrate the live user directory and forms with shared table, filter, feedback and confirmation primitives. Restore list state on return from detail and use server-sourced totals for account summaries and matching results. Test empty and failed queries, sorting, pagination, supported mutations, conflicting versions and protected administrator behavior.
- [x] 3.3 Integrate My Profile with the shared form patterns. Test permitted self-edits, recoverable failures, unsaved-change handling, password visibility and change, and session invalidation; verify that the UI exposes no role or account status editing.

## 4. Integration verification

- [x] 4.1 Run the dashboard unit suite and production build, then run the Chromium suite against the real loopback Vite/FastAPI stack with disposable PostgreSQL. Verify staff entry, role-specific navigation, legacy bookmarks, readiness recovery, and end-to-end account and incident non-regression.
