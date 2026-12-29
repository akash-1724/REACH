# REACH project completion and technical handoff

**Status snapshot:** 29 December 2026 · **Verified GitHub baseline:** [`d1e1a04`](https://github.com/akash-1724/REACH/commit/d1e1a04e5e3ca9a64f7f1f1b1217543bcdb3823f80a8a011b67284e09d4b9485)

REACH is a disaster coordination dashboard. The completed milestone takes a synthetic SOS report from submission and receipt through incident inspection, manual verification, duplicate comparison, priority ordering and overdue follow-up. The same application manages user accounts and supports password sign-in or an explicitly linked Google identity. It runs on loopback with synthetic incident data. It does not dispatch rescue teams or resolve cases.

This record describes delivered code, verified behavior, setup, and remaining work. It draws on the repository, OpenSpec checklists, test results and recorded project decisions. It contains no passwords, OAuth secrets, personal address mappings or database exports.

## Contents

- [Delivery and milestone status](#delivery-and-milestone-status)
- [Architecture and browser routes](#architecture-and-browser-routes)
- [Accounts, access and Google sign-in](#accounts-access-and-google-sign-in)
- [SOS intake and incident directory](#sos-intake-and-incident-directory)
- [Verification and duplicate comparison](#verification-and-duplicate-comparison)
- [Priority, overrides and overdue follow-up](#priority-overrides-and-overdue-follow-up)
- [Database and API reference](#database-and-api-reference)
- [Run and demonstrate REACH](#run-and-demonstrate-reach)
- [Verification and known limits](#verification-and-known-limits)
- [What remains](#what-remains)

## Delivery and milestone status

| Milestone | What shipped | OpenSpec status |
|---|---|---|
| Authentication foundation | Host-only account bootstrap, password authentication, browser sessions, logout/revocation, service health and server-side permission checks | [12/16 tasks](../openspec/changes/establish-authentication-foundation/tasks.md); final security gates remain open |
| User and role management | Administrator user directory and account changes, self-service profile and password changes | [11/11](../openspec/changes/add-user-role-management/tasks.md), active change |
| SOS and incident foundation | Versioned report submission, scoped case reads, revisions and durable receipts | [8/8](../openspec/changes/add-sos-intake-and-case-management/tasks.md), active change |
| Phase 1: Dashboard shell | Staff entry, role-aware navigation, legacy route redirects and connected account workspaces | [9/9](../openspec/changes/establish-coordination-dashboard-ui/tasks.md); [visual polish 11/11](../openspec/changes/polish-live-dashboard-ui/tasks.md) |
| Phase 2: Incident workspace | Structured synthetic intake, expanded directory and detail, private conflict recovery, filters and truthful counts | [27/27, archived](../openspec/changes/archive/2026-12-28-expand-sos-and-incident-management/tasks.md); [main capability synced](../openspec/specs/coordinator-incident-workspace/spec.md) |
| Phase 3: Verification, priority and alerts | Manual decisions, reversible links, priority policy and overrides, overdue escalation and follow-up | [30/30, archived](../openspec/changes/archive/2026-12-29-add-verification-priority-and-alerts/tasks.md): 23 original tasks plus 7 review follow-ups; all four specs synced |
| Google authentication | Optional browser sign-in and enrollment for all seven existing roles, operator approval and revocation | [9/9](../openspec/changes/add-google-authentication/tasks.md), active change; synthetic flow verified |
| Master roadmap | Tracks page/module dependencies and remaining work | [Active](../openspec/changes/reach-ui-expansion/design.md); Phase 4 planned |

**Implementation history.** The earliest repository commit is `0437a78` (9 December 2026). The dashboard foundation followed in `d329f80`, account management in `222b54d`, SOS foundations in `80f9d7f`, and the expanded incident/coordinator flows in `daee5f0`. Google sign-in was proposed in `be00e41`, implemented in `5748be1`, and verified in `5b2a3b3`. The team and agent handoff was published on GitHub `main` as `d1e1a04`. Earlier planning context and exact intermediate checks live in the linked change records.

## Architecture and browser routes

```text
React / TypeScript dashboard
    → Vite same-origin /api/v1 proxy
    → FastAPI routes, session and permission checks
    → SQLAlchemy / Psycopg
    → PostgreSQL (schema managed by Alembic)

Google sign-in (optional):
    Browser → Google account selection → same-origin FastAPI callback
    → existing REACH account → ordinary REACH browser session
```

Vite and the API bind to loopback. The browser talks to one origin. API code owns permission decisions, record scope, validation, write ordering and persistence. The browser owns accessible interaction, server-backed display, and transient drafts; a saved screen state is not evidence that a write committed. Main dependencies are recorded in [the frontend manifest](../dashboard/package.json), [npm lockfile](../dashboard/package-lock.json), [backend manifest](../backend/pyproject.toml) and [uv lockfile](../backend/uv.lock).

| Route | What works today | Main UI location |
|---|---|---|
| `/` and `/login` | Public staff entry, password sign-in, optional Google sign-in, and service-unavailable recovery | [`public-entry.tsx`](../dashboard/src/reach/public-entry.tsx), [`sign-in.tsx`](../dashboard/src/reach/sign-in.tsx) |
| `/coordinator` | Authenticated coordinator landing and navigation; the expanded operations overview is planned | [`authenticated-dashboard.tsx`](../dashboard/src/reach/authenticated-dashboard.tsx) |
| `/admin/users`, `/admin/users/new`, `/admin/users/:id` | User directory, account creation, account detail and authorised actions | [`user-management.tsx`](../dashboard/src/reach/user-management.tsx), [`account-form.tsx`](../dashboard/src/reach/account-form.tsx) |
| `/profile` | Profile display and edit, password change, Google enrollment when enabled | [`profile.tsx`](../dashboard/src/reach/profile.tsx), [`google-sign-in.tsx`](../dashboard/src/reach/google-sign-in.tsx) |
| `/coordinator/incidents` | Scoped directory, search, filters, paging and metrics with drill-down | [`live-incidents.tsx`](../dashboard/src/reach/live-incidents.tsx) |
| `/coordinator/incidents/synthetic` and `/coordinator/incidents/:id` | Synthetic intake/review and scoped incident details/correction | [`incident-form.tsx`](../dashboard/src/reach/incident-form.tsx), [`incident-detail.tsx`](../dashboard/src/reach/incident-detail.tsx) |
| `/coordinator/verification` | Evidence queues, human decisions, comparison and associations | [`coordination.tsx`](../dashboard/src/reach/coordination.tsx), [`coordination-evidence.tsx`](../dashboard/src/reach/coordination-evidence.tsx) |
| `/coordinator/alerts` | Priority queue, policy, urgency, overrides and overdue alert actions | [`coordination.tsx`](../dashboard/src/reach/coordination.tsx), [`coordination-action.tsx`](../dashboard/src/reach/coordination-action.tsx) |

The shared [`dashboard-shell.tsx`](../dashboard/src/reach/dashboard-shell.tsx) provides responsive navigation, account controls and connection feedback. [`dashboard-routes.ts`](../dashboard/src/reach/dashboard-routes.ts) defines canonical routes, selected `/dashboard/...` aliases and grant checks. Session restoration uses the API's `/auth/me`. Unauthorized deep links do not expose protected views. Operational screens use live API data, including explicit unavailable states; the existing UI uses Inter, light and dark themes, and keyboard-operable forms and dialogs.

## Accounts, access and Google sign-in

### Passwords, sessions and account management

1. **Provision:** `backend/reach_api/manage.py` exposes an interactive host-only bootstrap for the first administrator and operator commands for subsequent users. The initial migration creates no default account. An authorised administrator can also create accounts through the live user workspace.
2. **Sign in:** The API verifies the password against an Argon2id hash for an active account. Unknown usernames, bad passwords and disabled accounts return a generic sign-in failure. The configured browser `Origin` is required for browser writes.
3. **Restore access:** The browser receives an opaque, host-only, HttpOnly, SameSite session cookie. The database stores a digest, not the raw session token. HTTPS uses the secure cookie; local HTTP requires explicit loopback development mode and uses a separate cookie. Idle and absolute expiry default to 1,800 and 28,800 seconds.
4. **Manage users:** The administrator can search, filter and page accounts; create accounts; edit a display name; change roles; activate or deactivate an account; and reset passwords. Usernames are immutable through the API. Writes check the current account version, use `409` for conflicting updates, and protect the last active administrator. Passwords are never returned by the service.
5. **Manage your own profile:** Edit the display name or change the password after verifying the current one. The UI protects drafts and offers reload after conflicts. Password changes, role changes, deactivation and resets revoke affected sessions; reactivation does not restore revoked sessions. Logout revokes the current session.

Implementation: [`http/auth.py`](../backend/reach_api/http/auth.py), [`http/accounts.py`](../backend/reach_api/http/accounts.py), [`identity/accounts.py`](../backend/reach_api/identity/accounts.py), [`identity/credentials.py`](../backend/reach_api/identity/credentials.py), [`identity/sessions.py`](../backend/reach_api/identity/sessions.py), [`manage.py`](../backend/reach_api/manage.py).

### Roles and scopes

All seven roles have self-service profile and password grants. Role names are enum values, not usernames.

| Role | Additional active access |
|---|---|
| Administrator (`administrator`) | Account listing and management; not an incident reader by role alone |
| Disaster coordinator (`disaster_coordinator`) | Scoped incident reads, enabled synthetic intake, verification, associations, policy configuration, priority changes and alert management |
| Affected individual (`affected_individual`) | Ordinary SOS API submission where the reporter has an eligible household binding |
| Authorised caregiver (`authorised_caregiver`) | Role exists; caregiver submission workflow not enabled |
| Rescue team (`rescue_team`) | Role exists; operational rescue workflow not delivered |
| Volunteer (`volunteer`) | Role exists; operational registry/resource matching not delivered |
| Shelter manager (`shelter_manager`) | Role exists; shelter operations not delivered |

The service derives current grants from the account and checks record membership independently. Coordinator write grants are `incident:verify`, `incident:associate`, `incident:priority-policy`, `incident:priority-change`, and `incident:alert-manage`. Workspace navigation requires `incident:read` plus an applicable action grant; each control and server mutation checks its specific grant. A concealed record is indistinguishable from an absent one. See [`identity/permissions.py`](../backend/reach_api/identity/permissions.py), [`http/phase3_access.py`](../backend/reach_api/http/phase3_access.py), and the [access matrix](phase3-access.md).

### Google sign-in and first-time linking

- **Configure:** Google remains optional and off by default. A Web application OAuth client, private client secret, exact loopback callback and explicit enablement are required. The API exposes availability to the dashboard, not the OAuth secret.
- **Approve:** An operator approves an exact Google address for an existing active REACH account. Approval expires and can be cancelled. No account or role is created from a Google email address.
- **Enroll:** Sign in to REACH with a password, open **My profile → Google sign-in**, confirm the REACH password, then choose the approved Google identity. The service checks the same live REACH session, current approval and verified address, consumes the approval and links the provider issuer and stable subject.
- **Sign in afterwards:** **Continue with Google** uses the active link to issue an ordinary REACH session. The REACH account ID, role, record scopes and logout behavior are the same as with password sign-in. Later sign-ins identify the provider by its stable subject, not by a newly presented email address.
- **Recover:** Unlinked or disabled accounts receive no new session. A cancelled or failed flow leaves password sign-in available. An operator can revoke a link and its affected sessions without removing the password. A different identity needs a new approval and enrollment.

The server uses an OpenID Connect authorization-code exchange with PKCE, short-lived browser-bound state, a nonce, signature/issuer/audience/expiry verification and single-use callbacks. Provider tokens are not retained. Implementation: [`google_auth.py`](../backend/reach_api/http/google_auth.py), [`google_provider.py`](../backend/reach_api/identity/google_provider.py), [`google_flow.py`](../backend/reach_api/identity/google_flow.py), [`google_accounts.py`](../backend/reach_api/identity/google_accounts.py). Local setup and troubleshooting: [Google sign-in](google-sign-in.md).

**Live versus synthetic evidence:** The local instance was shown to open Google's real sign-in page. If Google displays **AgroG**, that is the OAuth project's branding; use a REACH-branded Google Cloud project/client. The test suite verifies end-to-end linking with a synthetic signing provider. Successful linking with a real Google account is not recorded as verified in this baseline.

## SOS intake and incident directory

### Submission, correction and receipts

1. A coordinator with the synthetic channel enabled and exactly one eligible creation scope opens **SOS & Incidents → Add incident · Synthetic**. Enter synthetic incident, category, headcount, confirmed coordinates and structured context. Unknown assistance fields stay `unknown` instead of being inferred.
2. Review before submitting. FastAPI validates the envelope and derives the actor, channel, scope and synthetic provenance. The reviewed dashboard uses v2; the synthetic API still accepts v1, and the ordinary reporter API accepts v1 and checks household access.
3. The case, original source revision, receipt and history commit together. `201` means accepted; `200` with the same receipt means an exact authorised replay. The receipt carries the message, report and case IDs, versions and service receipt time.
4. The original eligible coordinator can correct an in-scope synthetic report while the channel is enabled. The correction uses a new message ID, the same report ID, the next report version, the expected case version and a reason. The original remains in history. A stale write or altered reuse of a message ID receives `409`; re-review against the accepted state before sending a new correction.
5. When an accepted response is uncertain, retry the identical message rather than creating another report. When explicitly rejected, the eligible original owner can inspect limited conflict evidence and compare with the live revision. Rejected private text, contact details and locations are not copied into that conflict projection.

The receipt records **delivery** only. Team acceptance and rescue progress are displayed separately and do not advance automatically. Implemented in [`sos_schema.py`](../backend/reach_api/sos_schema.py), [`http/sos.py`](../backend/reach_api/http/sos.py), [`incident-form-model.ts`](../dashboard/src/reach/incident-form-model.ts), and [`incident-form.tsx`](../dashboard/src/reach/incident-form.tsx).

### Directory, details and metrics

- Search by case/report ID or location; combine category, delivery, team, rescue, receipt period, verification, urgency and follow-up filters, then sort and page. Private search fields go in a POST body and are not copied into the URL or HTTP log.
- Counts use a single scoped snapshot before pagination. **Newly received** uses today's UTC period by default or the selected first-receipt range; drill-down preserves other filters. `source_count` counts matching reports, while `total` counts distinct matching cases after linking.
- Detail keeps source-specific original and current revisions, household identity, categories, verified needs, statuses and decision history. A missing original remains inspectable; its authoritative first receipt is unavailable. Correction does not reset elapsed time.
- The awaiting-verification drill-down uses the authoritative `initial_review` condition, separate from a verification-state filter. Overdue is shown only when evaluator freshness permits it. Active rescue and resolution metrics have no authoritative states yet and remain unavailable.
- The browser restores directory filters and selection when returning from details and notes when a drill-down snapshot has changed. A missing or unrelated case returns `404` without leaking household data.

Implementation: [`http/incidents.py`](../backend/reach_api/http/incidents.py), [`incident-data.ts`](../dashboard/src/reach/incident-data.ts), [`live-incidents.tsx`](../dashboard/src/reach/live-incidents.tsx), [`incident-detail.tsx`](../dashboard/src/reach/incident-detail.tsx). Full payload and search semantics: [incident API](incident-api.md).

## Verification and duplicate comparison

### Information Verification

Choose an authorised scope and open a queued case. The workspace exposes pending review, stale or contradictory evidence, possible duplicates and reassessment. It shows original and current data, provenance, reported device time, service receipt time, latest decision and retained confirmed needs.

- Rules surface explicit conflicting statuses, count mismatches, different household identities, questionable timestamps and staleness. `unknown` does not count as a contradiction, and no rule automatically verifies a need.
- A reviewer can **confirm**, **correct**, **defer** or **request clarification**. Confirmed needs are distinct from source-reported categories. No confirmation is `null`; explicitly confirming no needs yields `[]`. Defer and clarify retain earlier confirmations. A clarification saves a local question; it does not send a message to a reporter.
- Decisions append history with the reviewed versions, evidence and reason. New evidence can trigger reassessment without erasing the earlier confirmation.

### Compare, link and reverse

Open two cases from the same authorised scope and compare source and household evidence side by side. Flag a candidate, keep it separate or explicitly select a shared case anchor and link an eligible standalone member. The UI warns about mismatched household IDs even when labels match. Links represent one operational case, not reassignment of original reports or proof of shared household demand.

Membership is flat and reversible. Directory counts, the priority queue, overdue alerts and resource-demand projections avoid counting the shared case twice. Original identities, revisions, receipts and decisions remain intact. On reversal, each detached source can recover its own earlier unresolved follow-up cycle with that cycle's alert, acknowledgement and escalation. Later shared actions remain inspectable in history. When a shared follow-up did not prove individual coverage, splitting can reopen earlier case deadlines independent of detach order.

Implementation: [`coordination.py`](../backend/reach_api/coordination.py), [`coordination_actions.py`](../backend/reach_api/coordination_actions.py), [`http/phase3.py`](../backend/reach_api/http/phase3.py), [`coordination-evidence.tsx`](../dashboard/src/reach/coordination-evidence.tsx). See the [coordinator service rules](phase3-service.md#verification-and-shared-cases).

## Priority, overrides and overdue follow-up

| Operation | What the service does |
|---|---|
| Set policy | An authorised coordinator defines ordered urgency levels, positive follow-up and escalation intervals per level, and a positive stale interval. There are no invented operational defaults. A server preview is required; changing the actor, scope, action, command, version or impact invalidates that reviewed preview. |
| Confirm urgency and rank | Highest confirmed urgency first, then longest authoritative waiting time, then stable anchor ID. Waiting starts at the earliest valid first service receipt in the group. An unreliable device clock does not affect ranking. Missing policy, urgency or valid receipt leaves the case inspectable but unranked. |
| Move or withdraw an override | A reasoned move sets an effective queue position without rewriting calculated rank or urgency. Changed ordering inputs, withdrawal or a superseding move can retire it. New receipts record actual effective rank before and after the move, separately from the requested positions. |
| Detect overdue work | A server evaluator runs at startup and every `REACH_FOLLOWUP_SWEEP_SECONDS` seconds (default 15; 0 disables it). It catches up after downtime, locks scoped work and prevents duplicate unresolved warnings. Original due time and detection time are separate fields, even when the alert originated on a linked member. |
| Escalate | Configured overdue escalation moves work to a separate review lane ahead of routine entries without changing urgency, bypassing blockers or implying dispatch readiness. The triggering source cycle is recorded separately from the displayed group alert. |
| Acknowledge or follow up | Acknowledging retains the overdue state. Documenting follow-up closes the cycle and schedules a new one without resetting total waiting time. Neither action resolves the incident. |
| Handle stale sweep data | With no policy, no successful sweep, disabled evaluation or a successful sweep more than two intervals old, the directory withholds overdue counts. An explicit overdue filter returns `409 overdue_unavailable`; existing recorded alerts are still inspectable. |

Actions are reviewed before confirmation and use a unique action ID and the expected scope version. The server serializes affected scope/case updates, checks live grants and session expiry after lock waits, and commits receipts in the same transaction as the decision. Exact authorised retry returns the original result; a changed command or stale decision requires new review. The browser keeps private drafts in memory, clears them on loss of access, and does not carry a stale alert action onto a replacement cycle.

Implementation: [`policy_preview.py`](../backend/reach_api/policy_preview.py), [`coordination_actions.py`](../backend/reach_api/coordination_actions.py), [`followups.py`](../backend/reach_api/followups.py), [`coordination-action.tsx`](../dashboard/src/reach/coordination-action.tsx). Operator labels: [Phase 3 UI](phase3-ui.md). Contracts: [coordinator API](phase3-api.md).

## Database and API reference

### Schema progression

| Revision | What it owns |
|---|---|
| [`0001_identity`](../backend/migrations/versions/0001_identity.py) | Accounts, bootstrap state, browser sessions, and foundation audit/throttle tables |
| [`0002_account_profile`](../backend/migrations/versions/0002_account_profile.py) | Display-name and account profile timestamps |
| [`0003_sos_cases`](../backend/migrations/versions/0003_sos_cases.py) | Record scopes and memberships, households, incidents, source reports/revisions, intake receipts, need snapshots and case events |
| [`0004_sos_metadata`](../backend/migrations/versions/0004_sos_metadata.py) | Structured revision metadata for v2 reports |
| [`0005_sos_conflict_evidence`](../backend/migrations/versions/0005_sos_conflict_evidence.py) | Limited owner-only rejected-correction evidence |
| [`0006_coordinator_review`](../backend/migrations/versions/0006_coordinator_review.py) | Scope review state, decisions, flat associations, priority, cycles and append-only review receipts |
| [`0007_policy_preview`](../backend/migrations/versions/0007_policy_preview.py) | Expected policy preview fingerprint and impact binding |
| [`0008_google_auth`](../backend/migrations/versions/0008_google_auth.py) | Google approvals, identity links, short-lived attempts and account-link events; current head |

ORM definitions are in [`persistence/`](../backend/reach_api/persistence/). The presence of initial audit or throttle tables does not mean that final shared throttling or full durable identity auditing has shipped. Run `alembic upgrade head` before starting updated services; rehearse schema downgrade only against disposable data.

### Implemented HTTP routes

All paths below are relative to `/api/v1`. Use the configured origin for protected browser writes. This is a route map; see linked contracts for request fields, validation and response shapes.

| Area | Routes |
|---|---|
| Service health | `GET /health/live`, `GET /health/ready` |
| Password auth | `POST /auth/login`, `GET /auth/me`, `POST /auth/logout`, `POST /auth/password` |
| Google | `GET /auth/google/availability`, `GET /auth/google/enrollment`, `POST /auth/google/start/login`, `POST /auth/google/start/enroll`, `GET /auth/google/callback` |
| Admin and profile | `GET /account/admin-check`; `GET/PATCH /account/profile`; `GET/POST /admin/users`; `GET/PATCH /admin/users/{account_id}`; `PATCH` that account's `/role` and `/status`; `POST` its `/password-reset` |
| SOS | `POST /sos/messages`, `POST /sos/synthetic/messages`, `GET /sos/messages/{message_id}/receipt` |
| Incidents | `GET /incidents`, `POST /incidents/search`, `GET /incidents/{incident_id}` |
| Verification and priority | `GET /verification/scopes`; `POST /verification/search`, `/verification/evidence`, `/verification/actions`, `/priority/search`, `/priority/preview`; aliases `POST /alerts/search` and `/alerts/actions` |

Common results: `401` for missing or expired sessions/unaccepted credentials, `403` for insufficient permission or incorrect browser origin, `404` for unavailable or concealed records, `409` for conflicts or unavailable overdue filtering, `422` for invalid request input, and `503` for unavailable dependencies. Protected responses are not cached; request logs record status, timing and request ID rather than personal search fields, submitted payloads or OAuth codes.

## Run and demonstrate REACH

Use the step-by-step [team handoff](team-handoff.md) for dependencies, database provisioning, account commands and a synthetic scope seed. The [contributor guide](contributor-guide.md) is the shorter file map and test entry point.

| Step | Where and what to do |
|---|---|
| Start API | In `backend`: `uv sync --locked`, configure private `backend/.env` using [the template](../backend/.env.example), run `uv run --locked alembic upgrade head`, then `uv run --locked python -m reach_api`. |
| Start dashboard | In `dashboard`: `npm.cmd ci`, then `npm.cmd run dev`. Default dashboard `http://127.0.0.1:5173`; default proxy target `http://127.0.0.1:8000`. |
| Use the configured origin | `REACH_BROWSER_ORIGIN` must match the dashboard address exactly. For a second instance on dashboard port 5174 and API port 8001, configure both the browser origin and Vite's `REACH_API_TARGET` accordingly. Use `REACH_INSECURE_LOOPBACK=true` for local HTTP only. |
| Check readiness | Open `/api/v1/health/ready` through the dashboard. A `503` is an API/database issue; changing a password will not fix it. |
| Create demo access | Bootstrap a local administrator, provision a disaster coordinator and grant one synthetic scope using the [team handoff](team-handoff.md#accounts-and-record-access). Set `REACH_ENABLE_SYNTHETIC_SOS=true` for synthetic intake. |
| Try the operations workflow | Sign in as coordinator, submit synthetic intake, open detail and verify needs. Compare case pairs and link only when evidence supports a shared incident. Configure a training policy with preview, confirm urgency and inspect priority and follow-up. Use training fixtures to exercise overdue behavior promptly. |
| Try optional Google | Configure a REACH-branded client and `<dashboard-origin>/api/v1/auth/google/callback`, privately approve an existing user, and link in **My profile** before experimenting with **Continue with Google**. |

Keep secrets and demo passwords out of Git, issue bodies, screenshots and sample data. Provision per-developer passwords or share test credentials through the team's approved secret store. Loopback test users and OAuth links are database state and do not travel with a Git push.

## Verification and known limits

| Check | Recorded evidence |
|---|---|
| Full post-push regression on `d1e1a04` | **100 PostgreSQL tests, 106 dashboard tests and 15 Chromium journeys passed** |
| Build and static checks | ESLint, TypeScript and the Vite production build passed; strict OpenSpec validation passed **10/10 items** |
| Phase 3 acceptance | [35 scenarios mapped](phase3-verification.md); independent follow-up review cleared the documented issues |
| Phase 3 visual/accessibility checks | 28 comparison/priority workspace views across seven widths and both themes; 60 narrow confirmation-dialog combinations; keyboard focus, contrast samples and simulated 200% zoom |
| Phase 3 performance | Final dedicated loopback run: **75/75 interactions** under 2 seconds, maximum **1,068.5 ms**, five coordinators and 100 unresolved cases. An earlier overlapping run had three overruns, maximum **2,403.8 ms**. Larger or remote workloads were not verified. |
| PostgreSQL migration/recovery | Disposable upgrades and rollbacks, legacy evidence preservation, competing decisions, link reversal order, lost-response replay and concurrent enrollment were exercised |
| Google | Synthetic provider exercises the browser handoff, signed claims, explicit enrollment, sign-in, scope preservation, logout, revocation and password fallback. A live Google account completion is not verified. |

Reproduce from `backend`:

```powershell
.\.venv\Scripts\python.exe tests/run_postgres.py .venv/Scripts/python.exe -m pytest -q --tb=short
.\.venv\Scripts\python.exe tests/run_postgres.py .venv/Scripts/python.exe -m tests.run_browser
# Run separately from other heavy checks:
.\.venv\Scripts\python.exe tests/run_postgres.py .venv/Scripts/python.exe -m tests.run_browser --performance
```

From `dashboard`: `npm.cmd test`, `npm.cmd run lint`, `npm.cmd run typecheck` and `npm.cmd run build`. From the repository root: `openspec validate --all --strict`. The browser runner expects dashboard dependencies and Playwright Chromium; install Chromium with `npx.cmd playwright install chromium` if needed. The harness provisions isolated synthetic accounts and databases and does not rely on a teammate's local credentials.

The test/build output still reports Starlette and Authlib `httpx` deprecation warnings and a Vite main-chunk size advisory. Accessibility evidence is automated and browser-based; physical mobile-device and screen-reader testing were not recorded. Existing coordination projections still load scope-wide data before pagination; profile longer histories before scaling.

## What remains

| Area | Remaining work |
|---|---|
| Phase 4: Overview | Live scoped trends, recent reports, activity, filtered metrics and an accessible data table. The current coordinator landing is not that operational overview. |
| Phases 5–9: Operations | Resource and volunteer registry, map, assignment and dispatch planning, rescue progression and resolution, shelter registry/occupancy, welfare and shortage reporting. |
| Phases 10–11: Models and simulation | E5 duplicate suggestions, DistilBERT assistance suggestions, and separate SimPy scenario analysis. The existing comparison and verification remain manual. |
| Android and offline | [Android foundation](../openspec/changes/establish-android-foundation/tasks.md) remains 0/6. Public mobile reporting, full caregiver workflow and durable/offline handoff are not delivered. |
| Wider deployment and final security | Complete the existing authentication gates for shared throttling, token-based CSRF, final identity audit, HTTPS/trusted proxy operation and protected storage/backups, then verify a permitted deployment. The current milestone remains synthetic and loopback-only. |
| Review and release | Phase 3 is archived and the Google sign-in change remains active. Keep roadmap and child-change status separate; review before archive. No production deployment is recorded. |

The [active roadmap](../openspec/changes/reach-ui-expansion/design.md) owns dependencies and future scope. Use the [SRS v1.1](REACH_SRS.pdf), [SDD](SDD.pdf), and the relevant OpenSpec change for requirement-level changes; this completion record is a dated implementation summary.
