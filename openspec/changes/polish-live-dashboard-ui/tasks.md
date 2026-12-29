# Tasks

Presentation-only change scoped to loopback and synthetic data in `C:\Projects\REACH\dashboard`. Do not modify `backend/`, migrations, APIs, permissions, routes, unmounted preview screens, deferred authentication security tasks, or `establish-android-foundation`. Follow `design.md` and `specs/dashboard-ui-polish/spec.md`; apply selective discipline from `tailwindcss`, `no-ai-design-slop`, `audit-ai-design-slop`, and `split-layout-technical` (from `C:\Projects\R\.agents\skills\`), avoiding glassmorphism/blur, 3D/WebGL, game HUD, or decorative motion.

## 1. Canonical theme tokens and CSS foundation

- [x] 1.1 Move the REACH teal/slate light and dark CSS variables from `dashboard/src/reach/operations.css` into `dashboard/src/index.css` (`:root` and `.dark`), keeping `card`, `popover`, `destructive`, `chart-*`, and `radius` tokens coherent and removing only duplicated root variable overrides from `operations.css` while preserving all `.reach-*` preview classes. Verify `npm run typecheck && npm run build` passes in `dashboard/`.
- [x] 1.2 Add small reusable Tailwind presentation helpers/constants (for styled native `<select>`, `<textarea>`, field labels, and non-color-only status pills with dark-mode contrast) without adding npm dependencies, and prepare to remove the global `.account-workflows` tag-level CSS block once live views are migrated. Verify clean lint/build with zero dynamic Tailwind class interpolation.

## 2. Sign-in and authenticated shell

- [x] 2.1 Align `dashboard/src/reach/sign-in.tsx` right-panel card, inputs, focus rings, password toggle, alert banner, and primary submit button to the canonical REACH teal/slate tokens while keeping the existing split `#102b3b` / `#83dfcb` layout and exact accessible semantics/validation. Verify `sign-in.test.tsx` passes unchanged.
- [x] 2.2 Polish `dashboard/src/reach/authenticated-dashboard.tsx` with a persistent `#102b3b` sidebar (`#83dfcb` REACH mark, clear active-route indicator) on `md:`+ viewports and a React-state mobile navigation drawer/sheet below `md:` (without introducing `window.matchMedia` / `useIsMobile()`), a sticky top bar showing account context and a directly visible `Sign out` button, styled checking/unavailable retry screens, and a structured overview account/permissions card. Verify `authenticated-dashboard.test.tsx` passes unchanged.

## 3. Account workflows

- [x] 3.1 Restyle `dashboard/src/reach/profile.tsx` using clean `Card`/`Badge`/`Input`/`Button` sections separating read-only account metadata (with non-color-only active/inactive and role indicators, mono/tabular timestamps), display-name form, and password-change form while preserving all labels, conflict/reload flow, and status/alert announcements. Verify `profile.test.tsx` passes unchanged.
- [x] 3.2 Restyle `dashboard/src/reach/user-management.tsx` (directory toolbar with styled native `<select>` controls, `Table` wrapped in internal horizontal scroll, empty/loading/error/retry states, pagination bar, create-account form, user-detail metadata/edit card, and `role`/`status`/`password-reset` dialogs with clear focus restoration) while keeping all existing labels, button text, dialog names, and status copy. Verify `user-management.test.tsx` passes unchanged.

## 4. Live incidents and CSS cleanup

- [x] 4.1 Restyle `dashboard/src/reach/live-incidents.tsx`: unified filter toolbar (styled native `<select>` controls), multi-axis non-color-only status pills (`delivery`, `team acceptance`, `rescue progress`, `Synthetic`), pagination bar (`Page <n> · <total> results`), incident detail layout (side-by-side/stacked Original vs. Current report revisions keeping exact `Description: <text>`, `Created:`, and `Received:` text, coordinator-verified needs, append-only history timeline keeping exact `Reason: <text>`), and the guarded synthetic SOS form and receipt panel (removing `flex!` overrides). Verify `live-incidents.test.tsx` passes unchanged.
- [x] 4.2 Remove the obsolete `.account-workflows` tag-level CSS override block from `dashboard/src/index.css` (and unused wrapper class if no longer referenced) and confirm no live screen relies on global element overrides. Verify `npm run typecheck && npm run lint && npm test && npm run build` all pass in `dashboard/` with zero weakened or skipped tests.

## 5. Integrated browser, visual, and OpenSpec verification

- [x] 5.1 Run Chromium Playwright E2E against the real loopback FastAPI + disposable PostgreSQL harness (`dashboard/e2e/auth.spec.ts`, `dashboard/e2e/user-management.spec.ts`, `dashboard/e2e/sos-intake.spec.ts`) without modifying backend files or weakening assertions. Record exact commands and pass/fail counts (or exact environment blocker if PostgreSQL cannot run locally).
- [x] 5.2 Visually inspect desktop and narrow mobile viewports (and dark-token contrast spot-check) across sign-in, checking/unavailable retry, overview, profile, users list/create/detail/dialogs, incidents list/detail, and synthetic SOS form + receipt. Confirm no horizontal page overflow, no clipped dialogs/tables, no color-only status indicators, and clean keyboard tab/focus rings; run a quick `audit-ai-design-slop` removal check to verify zero ornamental clutter or regressions.
- [x] 5.3 Run `openspec validate polish-live-dashboard-ui --strict` in `C:\Projects\REACH` and update `README.md` only if new visual/verification evidence needs recording. Confirm `git status` shows no unintended backend, preview-screen, or dependency changes.

## Workflow follow-up

- Review the finished change and verify implementation against `specs/dashboard-ui-polish/spec.md` using `openspec-verify-change` before archiving.
- Archive `polish-live-dashboard-ui` with `openspec-archive-change` once verification passes.
