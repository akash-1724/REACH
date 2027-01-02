# REACH contributor and agent guide

Run [isolated Compose checks](team/docker-maintenance.md) for backend, dashboard and Chromium changes. Follow [AGENTS.md](../AGENTS.md) and keep device tests native.

Use the [team handoff](team-handoff.md) to run the app. For product behavior,
start with [the SRS](REACH_SRS.pdf), [the SDD](SDD.pdf), and the relevant
OpenSpec change. The version printed in the checked-in SRS is v1.1;
`REACH_CONTEXT.md` uses v2.1 to label its module index.

## Where to work

| Work area | Entry points and references |
|---|---|
| Browser entry, layout and navigation | `dashboard/src/main.tsx`, `dashboard/src/reach/authenticated-dashboard.tsx`, `dashboard-routes.ts`, `dashboard-shell.tsx` |
| Sign-in, profile and accounts | `dashboard/src/reach/sign-in.tsx`, `google-sign-in.tsx`, `profile.tsx`, `user-management.tsx`; `backend/reach_api/http/auth.py`, `google_auth.py`, `accounts.py`; `backend/reach_api/identity/` |
| Authorization | `backend/reach_api/identity/permissions.py`, `sessions.py`, `http/phase3_access.py`; [Phase 3 grant matrix](phase3-access.md) |
| SOS intake and directory | `backend/reach_api/http/sos.py`, `incidents.py`; `dashboard/src/reach/live-incidents.tsx`, `incident-detail.tsx`; [incident API](incident-api.md) |
| Verification, associations, priority and alerts | `backend/reach_api/coordination.py`, `coordination_actions.py`, `policy_preview.py`, `followups.py`; `dashboard/src/reach/coordination.tsx` and companion files; [review API](phase3-api.md), [service](phase3-service.md), [UI](phase3-ui.md) |
| Database schema | `backend/reach_api/persistence/`, `backend/migrations/versions/`; use Alembic, and test upgrades against disposable data |
| Verification and fixtures | `backend/tests/`, `dashboard/src/reach/*.test.tsx`, `dashboard/e2e/`; [Phase 3 acceptance record](phase3-verification.md) |

Paths in the table with a filename only sit alongside the preceding full
path in that row.

## Current status and boundaries

- [Active UI roadmap](../openspec/changes/reach-ui-expansion/design.md):
  the shell/account work is implemented; Phase 2 incident work was archived;
  Phase 3 verification and priority was verified and archived, with its
  specifications synced.
  Phase 4 overview work is planned.
- [Google sign-in change](../openspec/changes/add-google-authentication/):
  implementation and synthetic verification are complete. Google is opt-in;
  passwords still work. Real enrollment requires private OAuth configuration
  and approval for an existing REACH account.
- The API is authoritative for identity, grants, record scope, session state,
  and acceptance of write operations. Treat the browser as a consumer of those
  checks; a hidden button is not an authorization control.
- Preserve original reports and service receipts. Linked incidents count as
  one operational case, but source evidence and histories remain independent.
  Use service receipt times for priority and keep acknowledgement, follow-up,
  and resolution distinct. Do not invent unavailable metrics.
- Use synthetic incident records and loopback listeners. Wider deployment,
  real emergency records, Android integration, automated matching, and
  final-phase security work are not part of the current demo.

## Verification commands

From `backend` after `uv sync --locked` (PowerShell):

```powershell
.\.venv\Scripts\python.exe tests/run_postgres.py .venv/Scripts/python.exe -m pytest -q --tb=short
.\.venv\Scripts\python.exe tests/run_postgres.py .venv/Scripts/python.exe -m tests.run_browser
```

The harness creates and removes its own PostgreSQL instance. Install the
dashboard dependencies before running Chromium; if Chromium is missing,
run `npx.cmd playwright install chromium` in `dashboard`. Run the separate
`--performance` browser command without other heavy jobs; it checks a
defined loopback workload, not a production response-time guarantee.

From `dashboard`:

```powershell
npm.cmd test
npm.cmd run lint
npm.cmd run typecheck
npm.cmd run build
```

From the repository root:

```powershell
openspec list
openspec status --change <change-name>
openspec validate --all --strict
```

The Google authentication baseline recorded 100 PostgreSQL tests, 106
dashboard tests and 15 Chromium journeys passing. See the
[Google verification notes](google-sign-in.md#verify-without-contacting-google)
for the distinction between synthetic and live checks.

## Hand off a change

1. Check `git status` and the current OpenSpec artifacts. Preserve edits you
   did not make, and keep each implementation tied to its owning change.
2. Verify the normal user entry point and the relevant failure cases. Update
   the existing documentation and checklist with actual results, including
   tests that could not be run.
3. Commit the scoped files with a descriptive message. Exclude local `.env`
   values, credentials, backups, test reports and generated builds. Share
   secrets separately as described in the [team handoff](team-handoff.md#share-access-privately).
4. Report the commit, test results, and outstanding decisions to the next
   contributor. Archive or deploy only when that action is approved.
