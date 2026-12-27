# REACH
Final Year Project

## Implementation progress

This milestone is **loopback-only and synthetic-data-only**. Do not use real accounts, people, or emergency records, or expose this build to the LAN or internet. The FastAPI service provides Alembic migrations, database health, restricted operator account provisioning, password authentication, revocable browser sessions and server-side authorization. The dashboard uses the real API and displays server-confirmed identity and grants. Operational screens remain disconnected previews; the identity milestone does not satisfy the SRS requirements for incident or household record-level access.

### Functional verification — 2026-12-26 (local date)

| Check | Result |
| --- | --- |
| Pytest against disposable PostgreSQL 18 | 26 passed, no skips; one test dependency deprecation warning |
| Vitest | 7 passed across 2 files |
| Chromium Playwright through Vite, FastAPI and a separate disposable PostgreSQL 18 instance | 2 passed |
| Dashboard production build (`tsc -b && vite build`) | Passed |
| `openspec validate establish-authentication-foundation --strict` | Passed |
| Separate real FastAPI process stop/restart smoke check | Passed; not included in the 35 automated tests |

The final rerun passed **35 tests**. The dashboard now applies the backend’s Unicode code-point limit to passwords; the real browser sign-in uses a synthetic password at that limit. PostgreSQL tests verify revocation with an observed concurrent row-lock wait and confirm that a newly signed-in, demoted account no longer has the administrator grant.

The suites ran using the existing local dependency installations; this run did not repeat a clean dependency install. The [OpenSpec checklist](openspec/changes/establish-authentication-foundation/tasks.md) records **the functional milestone complete (12/16 tasks)**. The four final-phase tasks remain unchecked; the change stays open.

**Outstanding for the final development phase:** shared login throttling and token-based CSRF (exact Origin validation is not the full CSRF protocol), durable and attributable identity audit (identity subset of REACH-REQ-78), HTTPS and trusted proxies, encrypted identity storage and backups, separate key custody, operator evidence for BitLocker or the platform equivalent (identity subset of REACH-REQ-77), and a LAN deployment smoke test. None was verified in the functional run. These gates must pass before deployment beyond loopback. The [proposal](openspec/changes/establish-authentication-foundation/proposal.md) distinguishes these gates from future operational modules, including resource-scoped RBAC (REACH-REQ-76), offline authorization (REACH-REQ-79) and incident history (REACH-REQ-78 and REACH-REQ-80).

## Backend development

Install Python 3.14 and uv. Use a dedicated PostgreSQL database for local development. Run these commands from the repository root in PowerShell:

```powershell
Set-Location backend
uv sync --locked
Copy-Item .env.example .env
# Set REACH_DATABASE_URL in .env to your private PostgreSQL connection URL.
uv run --locked alembic upgrade head
uv run --locked python -m reach_api
```

Use a `postgresql+psycopg://` URL and percent-encode any reserved characters in the connection credentials. `REACH_BIND_HOST` and `REACH_BIND_PORT` control the private API listener; `REACH_BROWSER_ORIGIN` is the exact loopback dashboard origin with no trailing slash. The default HTTPS origin is `https://localhost`; the API listener itself is private HTTP. `REACH_INSECURE_LOOPBACK` defaults to `false`. For dashboard development over local Vite HTTP only, set `REACH_INSECURE_LOOPBACK=true` and `REACH_BROWSER_ORIGIN=http://127.0.0.1:5173`; always use that exact origin in the browser. `REACH_SESSION_IDLE_SECONDS` and `REACH_SESSION_ABSOLUTE_SECONDS` default to 1800 and 28800, respectively.

From another terminal, check the local liveness and database readiness endpoints:

```powershell
Invoke-RestMethod http://127.0.0.1:8000/api/v1/health/live
Invoke-RestMethod http://127.0.0.1:8000/api/v1/health/ready
```

Readiness returns 503 if the database is not configured, unavailable, or the identity schema has not been applied. Do not run migrations against an unrelated or prototype database. Migrations do not create default accounts. The dashboard now requires this API and a provisioned test account.

### Provision local test accounts

After migrating an isolated database, run these commands from `backend/` in an interactive terminal. The bootstrap command works once. Later commands require the password of an active administrator. Passwords are requested through a hidden prompt; use randomly chosen throwaway passwords, never put them on the command line, and limit host and database access to developers authorized to manage the test instance.

```powershell
uv run --locked python -m reach_api.manage bootstrap test-admin
uv run --locked python -m reach_api.manage provision test-volunteer --operator test-admin --role volunteer
uv run --locked python -m reach_api.manage assign-role test-volunteer --operator test-admin --role rescue_team
uv run --locked python -m reach_api.manage disable test-volunteer --operator test-admin
```

The role-assignment and disable commands are examples of account maintenance; do not run the disable command before using that account in a functional login test.

### User and role management on loopback

Bootstrap stays CLI-only. After signing in as a synthetic administrator, use **Users** to search and filter accounts, create an account, edit its display name, or confirm role changes, activation/deactivation and password resets. The backend checks current permissions and versions, protects the last active administrator and revokes affected sessions on role, status and password changes. Reactivation does not restore old sessions. Use **My profile** to edit only your display name or to change your own password and sign in again. Usernames are immutable.

The administrator API is under `/api/v1/admin/users`; the signed-in profile is `/api/v1/account/profile`, and password changes still use `/api/v1/auth/password`. A version conflict requires reloading the account before saving again. Initial and replacement passwords are not returned by the API. Hand off synthetic credentials separately through a trusted local channel. There is no recovery delivery or mandatory change at next sign-in.

Migrate existing local synthetic databases with `uv run --locked alembic upgrade head` before starting the updated backend. The additive account-profile migration preserves accounts and sessions. It does not invent historical timestamps: unknown timestamps are displayed as unavailable. Downgrading that revision drops the new profile and timestamp fields, so test downgrade only on a disposable copy.

**User and role management verification (2026-12-27, local date):** 44 Pytest cases passed against disposable PostgreSQL 18 (one test-client dependency deprecation warning, no skips); 20 Vitest cases and all 4 Chromium Playwright cases passed. The dashboard production build and strict OpenSpec validation for both changes passed. All 21 user and role management acceptance scenarios have direct test evidence. The regression run includes UUID-stable pagination across identical display names, an administrator resetting an active account (existing sessions revoked, old password rejected, replacement password accepted), and cancelling then confirming an account deactivation through the live dashboard with success feedback and persisted status. Verification used existing local dependency installations and synthetic data on loopback. No final-phase security control was completed or verified.

### SOS intake and incidents (synthetic loopback only)

Use disposable PostgreSQL and apply `alembic upgrade head` before exercising this change. `0003_sos_cases` adds the case and reporting tables; downgrading to `0002_account_profile` deletes SOS reports, receipts, scopes and case history. Test rollback only on a disposable copy. The browser harness seeds two coordinators in separate record scopes. An identity administrator is not an incident reader, and an unlinked caregiver cannot report against another household.

The browser harness enables coordinator-only **Synthetic SOS** with `REACH_ENABLE_SYNTHETIC_SOS=true`. It is disabled by default. The ordinary `POST /api/v1/sos/messages` uses the same service as `POST /api/v1/sos/synthetic/messages`; the latter marks server-attributed synthetic provenance. Scope bindings come from controlled fixtures, not a client-supplied record or a public scope-edit endpoint.

For example, a version-one synthetic message has this shape (generate fresh UUIDs before use; keep the same envelope when retrying):

```json
{
  "schema_version": 1,
  "report_id": "1809b09f-1f39-4487-93a3-c0aca704b216",
  "message_id": "681a7fbf-5e41-4cea-9da0-ac8ab8100698",
  "report_version": 1,
  "created_at": "2026-12-27T09:30:00Z",
  "payload": {
    "description": "Synthetic test submission",
    "categories": ["medical_assistance", "evacuation"],
    "people_count": 2,
    "location": {"latitude": 9.97, "longitude": 76.28, "confirmed": true}
  }
}
```

The receipt contains `message_id`, `report_id`, `report_version`, `case_id`, `case_version`, and `received_at`. `201` means a committed new revision; `200` on an exact authorized replay returns the original receipt. A correction requires a fresh message ID, the next report version and `expected_case_version`. A `409` conflict is not a receipt and does not overwrite the accepted snapshot. Creation time is reported by the sender; receipt time comes from the server. `/api/v1/incidents` lists only in-scope cases; `/api/v1/incidents/{id}` includes current and original reports and case history. Receipt does not imply team acceptance or rescue progress, and manually reported categories are not coordinator-verified needs. Android, AI, rescue transitions and the four authentication security gates remain out of scope.

**SOS verification (2026-12-27, local date):** 59 PostgreSQL-backed Pytest, 24 Vitest and 5 Chromium Playwright tests passed, together with the dashboard production build and strict OpenSpec validation. A separate smoke check restarted the real FastAPI process and recovered the same accepted receipt and original provenance from PostgreSQL. Coverage includes an injected pre-commit failure with full rollback, concurrent retries, stale corrections, and scope isolation through the live dashboard. Pytest emitted one test-client deprecation warning and the dashboard build emitted a chunk-size advisory.

### Backend tests

With Docker Desktop running, the second command creates and removes a disposable PostgreSQL 18 container and includes real migration tests. Without a test database, the first command skips PostgreSQL integration tests. Never point those tests at a development or production database.

```powershell
uv run --locked pytest
uv run --locked python tests/run_postgres.py .venv/Scripts/python.exe -m pytest
```

## Dashboard Development

- Repository: https://github.com/akash-1724/REACH
- Windows checkout: `C:\Projects\REACH`
- Dashboard: `dashboard/`
- Environment: Native Windows with system-wide Git and Node.js LTS (includes npm)
- Stack: React, TypeScript, Vite, Tailwind CSS, and shadcn/ui (Radix, Nova)

### Setup

From the repository root, run:

```powershell
Set-Location dashboard
npm.cmd ci
npm.cmd run dev
```

Open [http://127.0.0.1:5173](http://127.0.0.1:5173) after starting the backend with that exact `REACH_BROWSER_ORIGIN`. The Vite proxy forwards `/api/v1` to `http://127.0.0.1:8000` by default; set the dashboard process's `REACH_API_TARGET` if the backend uses another loopback port.

Sign in with a provisioned synthetic account. The dashboard shows the server-confirmed identity and permissions; operational previews are not connected. The old Vite auth plugin, `auth:create` command, and `.reach-account.local` are not used by this build. See the OpenSpec proposals for SRS/SDD traceability and the separate local project context notes, if available, for broader module coverage.

### Dashboard tests

Run the frontend tests and install Chromium from `dashboard/`:

```powershell
npm.cmd test
npx.cmd playwright install chromium
```

With Docker Desktop running, execute the browser suite from `backend/`:

```powershell
uv run --locked python tests/run_postgres.py .venv/Scripts/python.exe -m tests.run_browser
```

This command starts disposable PostgreSQL 18, migrates a fresh database, provisions synthetic users with random passwords, and runs Playwright through the actual Vite proxy and FastAPI at random loopback ports. It does not use the local development `.env` connection or test against a deployed service. The automated outage case simulates a refused browser request, then checks that retry reaches the real service. In a separate 2026-12-26 smoke check, the real FastAPI process was stopped and its port verified unreachable while Vite and disposable PostgreSQL stayed up. Reload showed a retryable error and no protected content. After FastAPI restarted on the same port and database, retry restored the existing administrator session and the administrator check returned 200.

### Build the dashboard bundle

From the dashboard directory, run:

```powershell
npm.cmd run build
```
