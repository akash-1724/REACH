# Proposal

## Why

REACH’s loopback identity foundation supports password sessions and CLI account administration, but administrators cannot manage accounts from the dashboard and signed-in users cannot maintain their own profile there. Add those workflows before connecting operational records to dashboard roles.

## What Changes

- Add an administrator-only user directory with search, role/status filtering, sorting, pagination and account details, including creation and modification timestamps.
- Add administrator workflows for account creation, profile editing, assignment of one of the seven existing REACH roles, activation/deactivation and password reset. Require confirmation for consequential changes and preserve last-active-administrator protection and session revocation.
- Add a self-service profile and password-change screen. Users can edit their display name, not their username, role or status. Keep bootstrap and existing CLI commands available; administrator-only pages and APIs are not public enrollment.
- Introduce an authenticated React shell with a sidebar, header, user menu and logout. Navigation follows server grants and links only to working pages. Keep operational previews disconnected.
- Verify the functional module with synthetic accounts on loopback only. Keep the authentication foundation’s four final-phase tasks open and at lowest implementation priority; do not enable LAN or production use. Do not add public registration, recovery delivery, SOS, AI, rescue allocation, shelter management or operational relationship data.

## Capabilities

### New Capabilities

- `user-role-management`: Administrator account lifecycle and role management, self-service profiles, and permission-aware dashboard navigation.

### Modified Capabilities

None in the canonical specs. This additive change depends on the verified loopback baseline in [`establish-authentication-foundation`](../establish-authentication-foundation/proposal.md), which remains open. It extends the baseline’s CLI-only management surface with restricted browser administration; the existing public-access restrictions, role vocabulary and session guarantees remain in force.

## Impact

- `backend/`: extend the existing identity services, explicit permissions, FastAPI routes and Alembic-managed PostgreSQL account schema. Reuse password/session behavior; no replacement identity store.
- `dashboard/`: extend the existing authenticated React/TypeScript dashboard using Tailwind, shadcn/ui, React Hook Form and Zod.
- SRS v2.1 §2.3 and REACH-REQ-76, SDD §1.17: implements the account-facing portion of service-side role permissions, not operational record scope. Durable action history (REACH-REQ-78), traffic/storage/relay protection (REACH-REQ-77), offline access (REACH-REQ-79) and correction/restoration history (REACH-REQ-80) are not satisfied by this module. The new admin operations must be included in the deferred identity-audit scope.
