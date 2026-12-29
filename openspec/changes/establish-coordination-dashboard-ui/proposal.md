# Proposal

## Why

REACH already has live sign-in, account management, and scoped incident views, but it still organizes them under a single workspace with fixed-width desktop navigation. The first phase of the REACH UI expansion establishes permission-aware routes and a common design system before new operational modules are added.

## What Changes

- Add a public welcome page at `/` with staff sign-in as the primary action. Reuse `/login` and the existing session, credential, and account provisioning workflows.
- Add a responsive shared shell with a collapsible navy sidebar, grouped links for available pages, page titles, breadcrumbs, account controls, and an indicator driven by actual API readiness. Use a consistent light-slate canvas, white cards, and labelled status badges.
- Add `/coordinator`, `/admin/users`, and `/profile` as canonical destinations where supported by server grants. Preserve existing `/dashboard` bookmarks, including user and incident detail links. Carry the current incident directory, detail, and guarded synthetic SOS into the shell without expanding their behavior.
- Integrate the existing user directory, account forms, confirmations, and profile with shared table, form, loading, empty, and error patterns. Use account totals from the API; retain the identity and permissions overview until operational aggregation exists.
- Reserve operational search, notifications, pending-action counts, incident feature expansion, live overview metrics, additional role workspaces, and operational modules for later changes. Android, AI, allocation algorithms, simulations, and deployment security hardening are outside this phase.

## Capabilities

### New Capabilities

- `coordination-dashboard`: Public web entry, permission-aware workspace routing and navigation, service readiness feedback, and shared presentation contracts for live REACH workflows.

### Modified Capabilities

None. No published baseline specs are present. The open `dashboard-ui-polish` delta is the design predecessor: this proposal intentionally updates its light palette and adds canonical routes while preserving legacy entry points, readable dark mode, direct sign-out, and functional behavior.

## Impact

- Frontend: the Vite/React entry point and live `dashboard/src/reach/` views, shared shadcn/ui primitives and theme tokens, and dashboard unit and browser coverage.
- APIs: reuse the existing FastAPI session, profile, admin, incident, synthetic SOS, and readiness endpoints. No API contract changes, migrations, or new operational data are required.
- Follow-on order: expand SOS and incidents first, then verification and alerts, then a backend-aggregated overview. Registry, mapping, rescue planning and handoffs, shelter occupancy, welfare, shortages, AI, and scenarios follow as separate changes.
