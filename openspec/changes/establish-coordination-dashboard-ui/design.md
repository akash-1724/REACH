# Design

## Context

`dashboard/src/main.tsx` mounts `AuthenticatedDashboard` inside `BrowserRouter`. That component owns session restoration, the existing responsive navigation, and the `/dashboard` route tree. `auth-api.ts` returns server-confirmed username, role, and permissions. The profile and user directory already handle version conflicts and the directory returns a server-filtered `total`. The live incident pages and guarded synthetic intake are separate from the unmounted preview components in `App.tsx`. The existing FastAPI readiness endpoint checks database access, while liveness only confirms that the API process can respond.

## Goals / Non-Goals

**Goals:** Make the shell reusable without replacing domain-specific forms, route the actual working pages, and make connectivity and authorization independently understandable.

**Non-Goals:** Introduce new persistence, session or permission semantics, or mount preview components as functional pages. The reference repository was not identified by URL; use the supplied navigation brief as the direction for later modules and the live REACH checkout as the source for current behavior.

## Decisions

### Keep one guarded shell and one set of canonical destinations

Reuse React Router and the existing session handling. Use shared route metadata for menu sections, labels, breadcrumbs, and required grants to avoid mismatches between links and direct navigation. Show Overview and Incident Operations to incident readers, Administration to users with `account:list-users`, and My Profile for self-service access. `account:manage-users` continues to control user creation and management; synthetic intake requires both `incident:read` and `sos:synthetic`. Route guards never substitute for backend record authorization. Use the server username in the shell when no display name is available.

| Current URL | Canonical destination |
| --- | --- |
| `/dashboard` | Permission-based home: `/coordinator`, then `/admin/users`, then `/profile` where granted |
| `/dashboard/incidents` | `/coordinator/incidents` |
| `/dashboard/incidents/synthetic` | `/coordinator/incidents/synthetic` |
| `/dashboard/incidents/:id` | `/coordinator/incidents/:id` |
| `/dashboard/users` | `/admin/users` |
| `/dashboard/users/new` | `/admin/users/new` |
| `/dashboard/users/:id` | `/admin/users/:id` |
| `/dashboard/profile` | `/profile` |

Use replace redirects for aliases, carry query and fragment, and keep static segments separate from ID routes. An unauthenticated deep link redirects to sign-in and may resume only a recognised local destination after grants are checked; otherwise use the default landing. If no supported destination is authorised, show an access message with sign-out. Keep the existing two-column login and avoid adding an illustration unless an appropriate asset is available. Future access categories can be described as text on the welcome page without links. Separate role-specific route trees were considered, but would duplicate the shell and imply that unsupported dashboards exist.

### Extend the current UI primitives

Use Tailwind v4 tokens and the existing shadcn/ui and Lucide components, including the sheet, tooltip, dropdown, table, badge, and dialog primitives. Centralise the default palette: sidebar `#07111F`, actions `#0B1729`, hover `#14233B`, selection `#203653`, canvas `#F8FAFC`, cards `#FFFFFF`, main text `#0F172A`, secondary text `#64748B`, and borders `#E2E8F0`. Use red `#DC2626`, orange `#EA580C`, amber `#D97706`, green `#16A34A`, blue `#2563EB`, and grey `#64748B` as semantic accents; pair tinted fills with darker readable text. Keep the current dark theme legible wherever enabled.

Use Inter for UI typography (local font asset, with a system sans fallback) and a consistent desktop scale: titles 28/700, section headings 20/600, card headings 16/600, body 14/400, table headings 13/600, supporting text 13/400, badges 12/600, and available counts 30/700. Desktop targets: sidebar 272–288 px expanded or 72–80 px collapsed, header 64–72 px, content padding 24–32 px, card padding 20–24 px, card radii 12–16 px, button radii 8–12 px, inputs 40–44 px, table rows 52–60 px and gaps 16–24 px. Relax widths and gutters on narrow screens; let dense tables scroll inside their containers. Keep motion minimal and honour reduced motion. Reusing the primitives avoids importing the reference stack or replacing the current Vite setup.

### Use readiness as an independent, observable signal

Use a single shell-level, uncached `GET /api/v1/health/ready` check with a bounded timeout, modest polling while the signed-in tab is visible, and a manual retry. Match a successful readiness payload before recording a local success timestamp. Cancel pending probes on teardown and prevent stale responses from overwriting newer results. Display the last successful check only when one was actually observed. The readiness indicator neither starts nor clears sessions; authentication and page errors remain independent. Browser online flags and `/health/live` alone would miss database failure. There is no sync backend in this phase, so omit sync-specific states.

### Keep data and actions with their existing owners

Wrap page headings, table presentation, statuses, confirmations and request feedback in shared components, while leaving the existing request clients, field schemas and mutation rules with their workflows. Store non-sensitive list controls in URL query parameters and keep user search text in memory if it may contain personal data; restore both on detail return. Reuse the admin directory's filtered counts from the API. If summary counts are shown, get totals from the existing endpoint with appropriate independent filters, never from one page of results. Keep profile edits version-checked and preserve last-administrator protection and session revocation. Reuse incident list/detail and synthetic receipt behavior; do not map an SOS receipt to assignment or rescue progress. A generic CRUD framework or a preview data layer would obscure these different rules.

## Risks / Trade-offs

- A canonical route could break a bookmark or bypass a guard → centralise aliases, test static and ID routes, and enforce the same grant checks after redirects.
- Readiness polling can load a degraded API or race with retries → use one bounded check at a time, pause background polling, and keep state session-local.
- The open polish delta names different visual tokens → retain its accessible presentation and provenance behavior, treat this change as a follow-on, and reconcile the old palette and route-preservation wording when publishing the baseline so it does not conflict with the new canonical presentation.
- Long labels and table content can clip at narrow widths → allow wrapping and local table scrolling and verify the shell with keyboard focus and long names.

## Migration Plan

Deliver the shell, new destinations and legacy aliases together in the existing loopback-only build. Run verification against synthetic browser fixtures and disposable PostgreSQL. No data migration or new configuration is required. A prior frontend build can roll back against the same API; legacy bookmarks continue to work on either build, while the newer canonical URLs require the new frontend.
