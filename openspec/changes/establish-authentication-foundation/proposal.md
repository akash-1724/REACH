# Proposal

## Why

REACH's dashboard originally used a loopback-only sign-in prototype. The functional milestone replaces it with a PostgreSQL-backed identity and authorization service for loopback development before connecting operational data. Future emergency reporting must remain independent of continuous internet authentication.

## What Changes

- Add a modular FastAPI and PostgreSQL service, Alembic migrations, `/api/v1`, environment configuration, health checks, and safe structured errors and logs.
- Add operator-provisioned UUID accounts, REACH roles, revocable browser sessions, login throttling, CSRF protection, and deny-by-default authorization.
- Preserve the dashboard's compatible React, TypeScript, Vite, Tailwind and shadcn/ui setup. Adapt the branded sign-in and add a minimal, genuinely protected dashboard with session restoration and logout. Preserve existing operational UI source without connecting or exposing it as a live workflow.
- **BREAKING**: Retire the loopback Vite auth plugin, `npm run auth:create`, and unversioned `/api/auth/*` prototype. Provision new accounts; do not import the local prototype account or sessions.
- Record identity-only audit events. Defer public registration, recovery delivery, MFA, Android and offline identity, SOS/Nearby, AI, incidents, rescue and shelter workflows, and resource-scoped permissions.

## Delivery order

1. **Functional milestone (verified 2026-12-26):** Database operations, versioned APIs, password/session authentication, server-side identity RBAC, input and exact browser Origin validation, and dashboard integration are implemented for loopback with synthetic data only. See [tasks.md](tasks.md) and the [README](../../../README.md) for evidence. This milestone does not authorize LAN or production use.
2. **Final security phase (lowest implementation priority):** Complete login throttling, token-based CSRF, identity audit, HTTPS and proxy hardening, encryption-at-rest and backup verification, separate key custody, and LAN smoke tests. BitLocker verification applies where BitLocker is the platform control. These remain unchecked release prerequisites, not dependencies for functional development.

## Capabilities

### New Capabilities

- `authentication`: Credentials, browser sign-in, session lifecycle, password changes, and identity audit events.
- `access-control`: Restricted provisioning, REACH role assignments, live server-side permission checks and permission-aware UI.
- `backend-foundation`: Versioned service, database migrations, health and safe deployment configuration.

### Modified Capabilities

None. There are no existing OpenSpec capabilities.

## Impact

Adds `backend/`, integrates the existing `dashboard/`, and updates the README. Functional verification uses isolated PostgreSQL integration tests, Vitest and Playwright; passing those suites does not satisfy final-phase controls. Sources: `REACH_CONTEXT.md`, `REACH_SRS.pdf` v2.1 §§2.3 and 4.16.3, `SDD.pdf` §1.17, and `REACH_Tech_Stack.pdf` (reference PDFs supplied in `C:/Projects/R`).

| SRS requirement | Functional milestone | Deferred (final security phase or later change) |
| --- | --- | --- |
| REACH-REQ-76 | Current server-side permission checks for identity reads and writes; baseline roles and testable enforcement. | Household, team, shelter and incident record scope; limiting private contact, location and vulnerability data by purpose. |
| REACH-REQ-77 | Hash passwords and session tokens; restrict development to loopback and synthetic data. | **Final phase:** HTTPS, trusted proxies, encrypted identity storage/backups and separate key protection. **Later changes:** Operational/mobile data encryption, Android app-to-server traffic and protected relay payloads. |
| REACH-REQ-78 | Keep the audit schema and redact secrets from functional logs; an empty audit table is not compliance. | **Final phase:** Durable identity audit with event ID, timestamp, actor when known, target, outcome and account version for versioned mutations. **Later changes:** Operational history, including verification, overrides, merges, assignments, handoffs and capacity transitions. |
| REACH-REQ-79–80 | Not part of browser identity baseline. | **Later changes:** Permitted offline access and current permission/version checks on reconnect; traceable correction, reversal and restoration history. |
