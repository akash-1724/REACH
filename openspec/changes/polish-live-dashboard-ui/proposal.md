# Proposal

## Why

The live, API-backed REACH dashboard (`dashboard/src/main.tsx`) currently mixes mismatched visual styles: `dashboard/src/index.css` still ships the default purple starter theme (`--primary: #6445ce`, `--sidebar: #fff`) and global `.account-workflows` tag-level CSS hacks, while `dashboard/src/reach/sign-in.tsx` already uses the REACH deep-slate/teal identity (`#102b3b`, `#83dfcb`) and the unmounted preview screens define a cohesive disaster-operations palette in `dashboard/src/reach/operations.css`. Unifying all live screens around the REACH teal/slate palette improves readability, contrast, accessibility, and operational consistency without altering any backend code, API contract, route, or functional behavior.

## What Changes

- Canonicalize the REACH light and dark teal/slate design tokens from `dashboard/src/reach/operations.css` in `dashboard/src/index.css`, and remove fragile global `.account-workflows` tag-level overrides (including `flex!` workarounds in `live-incidents.tsx`) as live components adopt explicit Tailwind v4 and existing shadcn/ui styling.
- Polish the live authenticated shell (`dashboard/src/reach/authenticated-dashboard.tsx`): slate `#102b3b` sidebar with the `#83dfcb` REACH mark, clear active-route indicator, responsive mobile navigation drawer/sheet, sticky topbar, accessible account summary menu with a directly visible Sign out button, consistent checking/unavailable retry states, and a structured overview account/permissions card.
- Align `dashboard/src/reach/sign-in.tsx` to the canonical REACH teal/slate primary, focus-ring, input, card, and error tokens while keeping the existing split slate/teal layout.
- Polish `dashboard/src/reach/profile.tsx` with clear Card/Badge/Input/Button sections separating read-only account metadata, display-name editing, and password change.
- Polish `dashboard/src/reach/user-management.tsx`: unified directory filter toolbar, responsive table with clear status/role indicators, empty/loading/error/retry states, pagination bar, create-account form, user-detail metadata/edit card, and confirmation dialogs for role, status, and password reset.
- Polish `dashboard/src/reach/live-incidents.tsx`: unified incident directory filters, multi-axis non-color-only status badges (`delivery`, `team acceptance`, `rescue progress`, `Synthetic`), pagination bar, structured incident detail view (Original vs. Current report revisions, coordinator-verified needs, append-only history timeline), and the guarded synthetic SOS form and receipt panel.
- Keep scope strictly loopback/synthetic and presentation-only: zero changes to `backend/`, migrations, APIs, permissions, routes, auth/CSRF/session semantics, unmounted preview screens, `establish-authentication-foundation` deferred security tasks, or `establish-android-foundation`.

## Capabilities

### New Capabilities

- `dashboard-ui-polish`: Canonical REACH teal/slate light and dark theming, consistent component styling, responsive shell navigation, non-color-only status communication, and preserved accessibility/interaction contracts across all live API-backed dashboard screens.

### Modified Capabilities

None. No existing capabilities exist under `openspec/specs/`, and no functional requirement from the in-flight changes is altered.

## Impact

- **Modified frontend files (presentation only):** `dashboard/src/index.css`, `dashboard/src/reach/operations.css` (shared token alignment only, keeping unmounted preview classes intact), `dashboard/src/reach/authenticated-dashboard.tsx`, `dashboard/src/reach/sign-in.tsx`, `dashboard/src/reach/profile.tsx`, `dashboard/src/reach/user-management.tsx`, and `dashboard/src/reach/live-incidents.tsx`.
- **Unchanged:** `backend/`, PostgreSQL schema/migrations, `/api/v1` contracts, routes/URLs, form validation/state logic, permissions, unmounted preview modules (`App.tsx`, `command-overview.tsx`, `incidents.tsx`, `field-operations.tsx`, `review-operations.tsx`, `reach-map.tsx`, `workflow-ui.tsx`, `workspaces.tsx`), and npm dependencies (reuse installed Tailwind 4, `lucide-react`, and `dashboard/src/components/ui/`).
- **Tests:** Existing Vitest and Chromium Playwright suites (`sign-in.test.tsx`, `authenticated-dashboard.test.tsx`, `profile.test.tsx`, `user-management.test.tsx`, `live-incidents.test.tsx`, `auth.spec.ts`, `user-management.spec.ts`, `sos-intake.spec.ts`) remain intact and serve as the behavioral non-regression gate.
- **Design guidance applied:** Selective styling discipline informed by `tailwindcss`, `no-ai-design-slop`, `audit-ai-design-slop`, and `split-layout-technical` (from `C:\Projects\R\.agents\skills\`), explicitly excluding 3D/WebGL, glassmorphism/blur, game HUD, and decorative animation patterns.
