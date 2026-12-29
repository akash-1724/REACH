# Design

## Context

See `proposal.md` for motivation and scope. Current live entry point `dashboard/src/main.tsx` mounts `AuthenticatedDashboard`, which routes `/login`, `/dashboard`, `/dashboard/profile`, `/dashboard/users*`, and `/dashboard/incidents*`.

Observed styling gaps in the current codebase:
- `dashboard/src/index.css` defines starter purple tokens (`--primary: #6445ce`, `--sidebar: #fff`, `--background: #f7f7fb`) and global `.account-workflows` tag-level rules (`input`, `select`, `button:not([data-slot])`, `table`, `label`) that conflict with explicit Tailwind utility classes.
- `dashboard/src/reach/operations.css` (imported only by unmounted preview views) already defines the approved REACH teal/slate palette (`--background: #f2f6f7`, `--foreground: #132735`, `--primary: #08776e`, `--sidebar: #102b3b`, `--sidebar-accent: #214555`, `--border: #dce6e8`, `--ring: #319a92`, plus `.dark` tokens) and surface/priority styles.
- `dashboard/src/reach/sign-in.tsx` hardcodes `#102b3b` and `#83dfcb` on the left panel while inheriting purple tokens on the right form.
- `dashboard/src/hooks/use-mobile.ts` calls `window.matchMedia(...)` unconditionally, which throws in `jsdom` if `SidebarProvider` is mounted in unit tests without a mock.
- Installed libraries already include Tailwind CSS 4, `lucide-react`, `class-variance-authority`, `cn`, `radix-ui`, and shadcn/ui primitives under `dashboard/src/components/ui/` (`Badge`, `Button`, `Card`, `Dialog`, `Input`, `Separator`, `Sheet`, `Table`, `Tooltip`, etc.).

## Goals / Non-Goals

**Goals:**
- Make `dashboard/src/index.css` the single source of truth for REACH teal/slate light and dark tokens across all live routes.
- Eliminate `.account-workflows` tag-level overrides and `flex!` specificity workarounds in live components.
- Deliver a calm, crisp, high-contrast disaster-operations UI aligned with `tailwindcss`, `no-ai-design-slop`, `audit-ai-design-slop`, and `split-layout-technical` principles (restraint, proximity over nested card soup, crisp borders and tabular rhythm, mono styling only for technical IDs/coordinates/timestamps where helpful).
- Preserve 100% of existing Vitest and Playwright contracts without touching backend code or tests.

**Non-Goals:**
- Adding npm dependencies, 3D/WebGL/glassmorphism/blur effects, or ornamental motion.
- Modifying, mounting, or deleting unmounted preview screens (`App.tsx`, `command-overview.tsx`, `incidents.tsx`, `field-operations.tsx`, `review-operations.tsx`, `reach-map.tsx`, `workflow-ui.tsx`, `workspaces.tsx`).
- Implementing theme-switcher UI inside the live shell (only keeping light and `.dark` CSS tokens coherent; adding a switcher would expand functional scope).
- Changing routes, API endpoints, payloads, permissions, CSRF/session behavior, or deferred security/Android changes.

## Decisions

1. **Canonicalize REACH tokens in `index.css` and deduplicate `operations.css` carefully.**
   - Move the light and dark REACH teal/slate CSS custom properties from `operations.css` into `dashboard/src/index.css` (`:root` and `.dark`), keeping `card`, `popover`, `destructive`, `chart-*`, and `radius` variables coherent in both modes.
   - Leave preview-only class rules (`.reach-panel`, `.reach-metric`, `.reach-topbar`, etc.) intact in `operations.css`, removing only duplicated root variable overrides if safe so preview screens inherit the identical canonical palette without regressions.
   - Alternative rejected: importing `operations.css` inside `authenticated-dashboard.tsx` would pull unmounted preview styling into the live route bundle and risk specificity clashes.

2. **Remove `.account-workflows` global element hacks progressively, then delete the block.**
   - Introduce small local Tailwind class constants or reusable presentation helpers (e.g., `nativeSelectClass`, `textareaClass`, `labelClass`) instead of global element selectors or `@apply` overuse.
   - Remove `flex!` overrides in `live-incidents.tsx` once `.account-workflows label` is gone.
   - Alternative rejected: adding more `!important` overrides increases fragility and hides spacing defects.

3. **Keep styled native `<select>` controls rather than swapping to Radix `<Select>`.**
   - Existing unit and E2E tests (`user-management.test.tsx`, `live-incidents.test.tsx`, `user-management.spec.ts`) interact via `getByLabelText("Role" | "Sort by" | "Category" | "Status" | "Order")` + `fireEvent.change(...)`.
   - Styling native `<select>` elements to match `Input` height, border, radius, background, focus ring, and dark mode keeps full keyboard accessibility and zero test regressions.
   - Alternative rejected: Radix `<Select>` renders a button combobox and breaks `fireEvent.change` and native mobile pickers.

4. **Build the responsive sidebar shell without `useIsMobile()` / `window.matchMedia`.**
   - Use pure CSS responsive visibility (`hidden md:flex` persistent `#102b3b` sidebar with `#83dfcb` REACH brand mark and `inset 2px 0` active indicator) plus a lightweight React-state mobile menu toggle opening a `Sheet` (or accessible slide-over nav region) below `md:`.
   - Keep `Sign out` directly visible inside the sticky topbar (not buried inside a collapsed menu), and replace `<details>` account summary with a clean compact account readout + profile link (or accessible `DropdownMenu` whose trigger displays the username while `Sign out` remains a top-level sibling button).
   - Alternative rejected: mounting `SidebarProvider` pulls in `use-mobile.ts` (`window.matchMedia`), which crashes `authenticated-dashboard.test.tsx` in `jsdom` unless test infrastructure is modified.

5. **Preserve all test-observable DOM semantics and exact copy.**
   - Keep exact strings asserted by existing tests:
     - Shell / Auth: `"Sign in"`, `"REACH sign-in unavailable"`, `"Try again"`, `"Signed-in account"`, `"View your account"`, `"Administrator access check"`, `"My profile"`, `"Users"`, `"Incidents"`, `"Sign out"`.
     - Profile: `"My profile"`, `"Display name"`, `"Save profile"`, `"Reload profile"`, `"Profile saved."`, `"Current password"`, `"New password"`, `"Confirm new password"`, `"Change password"`, alert containing `"rejected"` or `"Your profile changed elsewhere"`.
     - Users: `"Users"`, `"Create account"`, `"Search"`, `"Role"`, `"Status"`, `"Sort by"`, `"Order"`, `"Reset filters"`, `"No users match these filters."`, `"Retry"`, `"Previous"`, `"Next"`, row username as `<button>`, `"Deactivate account"` / `"Activate account"`, `"Change role"`, `"Reset password"`, dialog title `"<Action> for <username>"`, `"Cancel"`, `"Confirm"`, `"Applying…"`, `"Account updated successfully."`, `"Reload current record"`.
     - Incidents & Synthetic SOS: `"Incidents"`, `"Synthetic SOS"`, `"Search incidents"`, `"Category"`, `"Status"`, `"No incidents found."`, `"Page <n> · <total> results"`, `"Original report"`, `"Current report"`, `"Created: <date>"`, `"Received: <date>"`, `"Description: <text>"`, `"Reason: <text>"`, `"Distress description"`, `"Medical assistance"`, `"People count"`, `"Latitude"`, `"Longitude"`, `"Confirm location"`, `"Submit synthetic SOS"`, `"Retry submission"`, `"Receipt confirmed"`.
   - Ensure `Table` wraps horizontally overflowing content inside its own `overflow-x-auto` container so the page never overflows horizontally on narrow mobile screens.
   - Ensure status, role, and multi-axis incident pills use subtle tinted surfaces + crisp border + icon/dot + explicit text (no color-only meaning).

6. **Restrained visual hierarchy (`no-ai-design-slop` / `split-layout-technical`).**
   - Avoid wrapping every element inside nested rounded cards; group related fields with whitespace, subtle `border-t`/`border-b` rules, and a single outer panel per logical section.
   - Use subtle `font-mono` tabular numerals (`tabular-nums`) for technical identifiers, coordinates, versions, and timestamps while keeping headings/prose in the existing `Geist Variable` sans font.
   - Zero decorative blurs, gradients, glowing orbs, or idle motion; keep `animate-spin` strictly on active pending spinners (`LoaderCircle`).

## Risks / Trade-offs

- **Global CSS change affecting unmounted preview screens** → Move tokens identically from `operations.css` to `index.css` and leave all `.reach-*` preview classes untouched; confirm TypeScript build still passes.
- **Radix/Tailwind focus or contrast regressions in dark mode** → Verify contrast and explicit `dark:` surface variants on tinted badges (e.g., teal/amber/rose/slate status chips) and native `<select>` / `<textarea>` controls.
- **Test selector breakage from splitting text nodes** → Keep asserted composite strings (like `"Description: <text>"`, `"Reason: <text>"`, `"Created: <date>"`, `"Received: <date>"`, `"Page <n> · <total> results"`) inside single elements and run full Vitest + Playwright suites as the gate.
- **Mobile horizontal overflow on dense user table or coordinate inputs** → Use `Table`'s internal `overflow-x-auto` wrapper, `min-w-0` grid children, and responsive wrapping toolbars; inspect narrow viewport screenshots.
- **Local PostgreSQL prerequisite for Playwright** → Use the existing `backend/tests/run_postgres.py` + `run_browser.py` harness without modifying backend files; if Playwright cannot start locally, record the exact blocker rather than claiming E2E passed.
