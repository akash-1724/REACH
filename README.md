# REACH

REACH is a disaster coordination prototype with a React dashboard, a FastAPI backend, PostgreSQL and a native Android app. **Use synthetic data on your own computer only.** This build does not dispatch emergency services.

[Install on Windows](#install-on-windows) · [Sample logins](#sample-user-ids-and-passwords) · [Coordinator setup](#give-the-coordinator-a-demo-district) · [Daily use](#daily-use) · [Android](#android-studio) · [Troubleshooting](#troubleshooting)

## Install on Windows

1. Install [GitHub Desktop](https://desktop.github.com/) and [Docker Desktop](https://docs.docker.com/desktop/setup/install/windows-install/). Follow the [WSL 2 setup guide](https://learn.microsoft.com/windows/wsl/install) if needed. Enable virtualization, restart if prompted, then open Docker Desktop and wait for the Linux engine to start. Keep at least 10 GiB free on the project drive and check Docker's disk allocation.
2. In GitHub Desktop choose **File → Clone repository → URL**. Paste `https://github.com/akash-1724/REACH.git`, choose a local folder and click **Clone**. Use **Repository → Show in Explorer**. You should see `compose.yaml` and six REACH batch files. If testing before the Docker changes are merged, select `containerize-reach-development-environment` under **Current branch** first.
3. Double-click **Setup-REACH.bat**. It generates private settings, builds the images, initializes PostgreSQL 18, runs Alembic and starts the API and dashboard. Keep the terminal open while the first downloads finish. You do not need separate Python, Node.js or PostgreSQL installations for Docker mode.
4. At the administrator prompt, type **YES**, enter `admin`, then enter and confirm a private password. The password stays invisible while you type. You can skip this prompt and use the bootstrap command below later.
5. Open [REACH sign-in](http://127.0.0.1:5173/login) and use the administrator you just created. [API readiness](http://127.0.0.1:8000/api/v1/health/ready) should show `{"status":"ready"}`. If the browser opens before you finish setup, return to the terminal to finish creating the administrator.

Each teammate gets a separate local database. Pulling code does not copy accounts, passwords or reports. Google sign-in is optional and disabled by default.

### Linux and macOS

Install [Git](https://git-scm.com/downloads), [Docker with Compose](https://docs.docker.com/compose/install/) and OpenSSL. Start Docker, then run these commands in a terminal.

```sh
git clone https://github.com/akash-1724/REACH.git
cd REACH
sh scripts/setup.sh
```

To test before the Docker changes are merged, add `--branch containerize-reach-development-environment` to the clone command. Use `sh scripts/setup.sh backend` for API and database only. Stop with `docker compose -f compose.yaml stop`. Follow the same account steps below. See [portable commands and maintenance](docs/team/docker-maintenance.md) for details. The Windows path has the most testing.

## Sample user IDs and passwords

**These are public examples, not preinstalled logins.** They work only if you create the matching accounts and enter those passwords. Use them only for a disposable, local demonstration. Choose unique private passwords for any database you keep. Never reuse a personal password or paste passwords into commands.

| Role | User ID | Example password | What to try |
|---|---|---|---|
| Administrator | `admin` | `Demo-Admin-482!` | Create accounts and manage roles |
| Disaster coordinator | `coordinator` | `Demo-Coord-593!` | Review incidents and alerts after district assignment |
| Affected individual | `reporter` | `Demo-Report-614!` | Sign in and check the profile |
| Authorised caregiver | `caregiver` | `Demo-Carer-725!` | Check caregiver sign-in and profile |
| Rescue team | `rescue` | `Demo-Rescue-836!` | Check role and profile |
| Volunteer | `volunteer` | `Demo-Helper-947!` | Check personal account access |
| Shelter manager | `shelter` | `Demo-Shelter-158!` | Check role and profile |

### Create the accounts

Run commands from the repository root with the API running. On Windows, use **Open in Terminal** in the project folder. **Skip bootstrap if you created an administrator during setup.** It works only once per database.

```sh
docker compose -f compose.yaml exec api python -m reach_api.manage bootstrap admin
```

Sign in as the administrator and use **User Management → Create account**, or run the commands below one at a time. Replace `admin` after `--operator` if you chose a different administrator name. Each command asks for the administrator password first, then the new user's password twice. Passwords must be 12–128 characters. Create only the roles you need.

```sh
docker compose -f compose.yaml exec api python -m reach_api.manage provision coordinator --operator admin --role disaster_coordinator
docker compose -f compose.yaml exec api python -m reach_api.manage provision reporter --operator admin --role affected_individual
docker compose -f compose.yaml exec api python -m reach_api.manage provision caregiver --operator admin --role authorised_caregiver
docker compose -f compose.yaml exec api python -m reach_api.manage provision rescue --operator admin --role rescue_team
docker compose -f compose.yaml exec api python -m reach_api.manage provision volunteer --operator admin --role volunteer
docker compose -f compose.yaml exec api python -m reach_api.manage provision shelter --operator admin --role shelter_manager
```

Sign out before switching users. If an account already exists, use the administrator's account management screen to reset its password. The generated PostgreSQL password in `.env` is separate from every app login.

## Give the coordinator a demo district

A new database contains no incidents. An administrator manages users, while a coordinator needs a district assignment to see incident records. For a fresh synthetic database with the default database settings and a new `coordinator` account, open PostgreSQL from the repository root.

```sh
docker compose -f compose.yaml exec db psql -U reach -d reach
```

Paste the following SQL **inside psql**. It assigns a district without creating incidents.

```sql
WITH demo_scope AS (
  INSERT INTO record_scope (id, name)
  SELECT gen_random_uuid(), 'Synthetic demo district'
  FROM account
  WHERE username = 'coordinator' AND active AND role = 'disaster_coordinator'
  ON CONFLICT (name) DO UPDATE SET name = EXCLUDED.name
  RETURNING id
)
INSERT INTO coordinator_scope (scope_id, user_id)
SELECT demo_scope.id, account.id
FROM demo_scope
CROSS JOIN account
WHERE account.username = 'coordinator'
  AND account.active AND account.role = 'disaster_coordinator'
ON CONFLICT DO NOTHING;
```

Type `\q` and press Enter to leave psql. Sign back in as `coordinator`. For optional synthetic intake, set `REACH_ENABLE_SYNTHETIC_SOS=true` in the root `.env` and restart. Use exactly one eligible district. See the [incident API guide](docs/incident-api.md) for the reporting workflow.

## Daily use

| Windows launcher | What it does |
|---|---|
| **Setup-REACH.bat** | First setup or repair missing settings |
| **Start-REACH.bat** | Choose **1** for the full app, **2** for backend only, **3** for Android or **4** for automated tests |
| **Check-REACH.bat** | Show services and check readiness |
| **Restart-REACH.bat** | Rebuild changed dependencies, apply migrations and resume the previous mode |
| **Backup-REACH.bat** | Save a timestamped dump and checksum under `backups/` |
| **Stop-REACH.bat** | Stop the project and keep the database |

The Start menu also offers **5** status, **6** logs, **7** restart, **8** stop, **9** backup and **10** exit. Exiting the menu leaves services running. Edit source normally for hot reload. Before pulling team updates, protect local edits and back up important synthetic data. Pull in GitHub Desktop, restart and check readiness.

For testing and recovery see [isolated test commands and backup restoration](docs/team/docker-maintenance.md). Keep the root `.env`, dumps and checksums private. Never delete volumes to fix a startup error.

## Android Studio

Keep [Android Studio](https://developer.android.com/studio), the SDK, ADB and emulator on the host. Install SDK Platform 37.1, Platform Tools and Emulator. Follow the [Android setup guide](docs/android-development.md) to create and boot `REACH_API_37` or authorize a USB device. Open the `android/` folder in Android Studio.

Choose **Start-REACH.bat → 3** and select the device serial if prompted. With the default ports, run the following from the repository root in PowerShell.

```powershell
$env:JAVA_HOME = "$env:ProgramFiles\Android\Android Studio\jbr"
Set-Location android
.\gradlew.bat :app:installDebug -PreachApiPort=8000 "-PreachBrowserOrigin=http://127.0.0.1:5173"
```

Open REACH on the device and sign in with a provisioned account. If the launcher prints different properties, use those instead. ADB reverse connects the device to the API. Do not expose a LAN port. This Docker branch includes the authentication prototype. The separate Android SOS change is required for household, caregiver consent and offline reporting tests.

## Troubleshooting

| Problem | What to do |
|---|---|
| Batch files missing | Check the current GitHub Desktop branch and open the repository root. |
| Docker unavailable | Start Docker Desktop, check Linux containers and WSL 2, then run Setup again. |
| Login rejected | Confirm you created the account on this computer. Use the password entered during provisioning. |
| Port busy | Change `WEB_PORT` or `API_PORT` in the root `.env` and restart. Use the printed URL. Do not substitute `localhost` for `127.0.0.1`. |
| Dashboard empty | Check the role, district and whether any synthetic reports exist. |
| API unavailable | Run Check, then Start menu **6**. Share only redacted errors. |
| Migration error | Record the revision IDs and contact the backend owner. Keep the original volume and matching checkout. |
| Google sign-in unavailable | Password login works without Google. For optional setup see [Google sign-in](docs/google-sign-in.md) and [Docker configuration](docs/team/docker-maintenance.md). |

See the [verification record](docs/team/docker-verification.md) for tested workflows and limitations, the [team handoff](docs/team-handoff.md) for native setup, and the [contributor guide](docs/contributor-guide.md) for code ownership.

## Historical implementation notes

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

## Backend development (native fallback)

Install Python 3.14 and uv. Use a dedicated PostgreSQL database for local development. Run these commands from the repository root in PowerShell:

```powershell
Set-Location backend
uv sync --locked
if (!(Test-Path .env)) { Copy-Item .env.example .env }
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

REACH supports seven roles: administrator, disaster coordinator, volunteer,
rescue team, shelter manager, affected individual and authorised caregiver.
`admin` and `coordinator` are example local usernames. An administrator
manages accounts; a disaster coordinator works on incidents in assigned
record scopes. Neither username nor password is installed by default.

See [Google sign-in on loopback](docs/google-sign-in.md) for optional Google
client configuration and account-link approval.

Sign in through the dashboard URL that matches `REACH_BROWSER_ORIGIN`.
If you have more than one local instance running, first check
`<dashboard-origin>/api/v1/health/ready`. A `503` means the instance
is unavailable; check the API and database before retrying the password.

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

#### Phase 3 coordinator review (verified and archived)

**Local verification, 2026-12-29:** 91 disposable PostgreSQL tests, 105 dashboard tests and 14 Chromium journeys passed, including 60 narrow-screen dialog combinations. ESLint, TypeScript, production build and strict OpenSpec validation passed. Independent re-review cleared the follow-up fixes. Starlette warned about its TestClient dependency and Vite flagged a 676.76 kB main chunk. The [acceptance record](docs/phase3-verification.md) maps all 35 scenarios and documents the query profile and test limits.

Use only synthetic records on loopback. Apply `alembic upgrade head` in the disposable database before starting the API. **Verification** (`/coordinator/verification`) and **Priority & Alerts** (`/coordinator/alerts`) use the signed-in coordinator’s record scope. A coordinator can review a source, record a reason and confirm or correct the verified needs independently of the reporter’s version. A clarification records a question for local follow-up. It does not send a message.

Compare both originals before linking reports. Select the anchor explicitly and document why they describe one incident. The incident directory counts the group once; use a report ID to inspect an individual source. Household needs remain separate. Reversing a link preserves the originals and decisions. Review urgency and outstanding deadlines after membership changes. Earlier deadlines can reopen on reversal because a group follow-up alone cannot establish which households were reached.

Configure ordered urgency levels and positive follow-up, escalation and stale intervals in minutes before relying on calculated priority. No operational thresholds are supplied. Queue time starts at the earliest service receipt in the group. Device time is informational. An overdue acknowledgement retains the condition. Escalation requests coordinator review without changing urgency; record a follow-up to schedule the next cycle. Neither action dispatches a team or resolves the case.

The API checks follow-up deadlines on startup and every `REACH_FOLLOWUP_SWEEP_SECONDS` seconds (15 by default; 0 disables the periodic worker). This interval controls service polling only. If two checks are missed, the directory withholds the overdue count and rejects overdue filters until a fresh sweep succeeds. Review the recorded alerts and last successful sweep before acting.

The `0007_policy_preview` migration follows `0006_coordinator_review`. Preview the impact before saving a policy. A changed command, version or impact requires another preview. See the [access matrix](docs/phase3-access.md), [review API](docs/phase3-api.md), [service and recovery guide](docs/phase3-service.md), [incident filters](docs/incident-api.md), [scenario evidence](docs/phase3-verification.md) and [active roadmap](openspec/changes/reach-ui-expansion/design.md). Phase 3 was [archived](openspec/changes/archive/2026-12-29-add-verification-priority-and-alerts/) with all four specifications synced. Android, E5, DistilBERT and advanced security hardening remain deferred.

**Phase 3 performance (2026-12-29).** The benchmark command below now covers five simultaneous coordinators, 100 unresolved synthetic cases in their shared scope and an unrelated case in another scope. One report entered through FastAPI with a controlled earlier service clock. A training policy and urgency decision made it overdue and escalated. Chromium checked the visible alert, escalation label, IDs and descriptions against the service. Three rounds produced 75 successful interactions under the 2,000 ms limit.

| Interaction | Samples | Median | Maximum |
|---|---:|---:|---:|
| Category with delivery filter | 15 | 553.0 ms | 1,068.5 ms |
| Add verification to those filters | 15 | 433.2 ms | 547.3 ms |
| Open details and verify separate statuses | 15 | 555.6 ms | 603.5 ms |
| Open verification queue | 15 | 703.5 ms | 822.4 ms |
| Open priority queue with overdue escalation | 15 | 471.6 ms | 569.4 ms |

The dedicated follow-up run peaked at 1,068.5 ms. The previous dedicated run peaked at 1,237.8 ms. In an earlier run overlapping the PostgreSQL and Chromium regressions, three category-filter interactions exceeded two seconds (maximum 2,403.8 ms). The dedicated runs do not establish a two-second guarantee under additional host load.

Windows 11 build 26300, i7-11800H, 8 GB installed RAM, PostgreSQL 18.7 in Docker, Python 3.14.11, FastAPI 0.168.5, SQLAlchemy 2.1.10, Node 26.15.0, headless Chromium 158.0.8127.18 at 1280×720. Warm loopback UI to rendered result; excludes login, fixture setup, remote connectivity and larger workloads. The generated JSON under `dashboard/playwright-report/performance/` is replaced on each run.

#### Phase 2 coordinator workspace

Apply `0004_sos_metadata` and `0005_sos_conflict_evidence` with `alembic upgrade head`, then update the API before the dashboard. Keep `REACH_ENABLE_SYNTHETIC_SOS` disabled (the default) outside authorised synthetic exercises. For rollback, disable writes and keep the compatible API and migrations while v2 records exist. Downgrading can drop conflict evidence and revision metadata; test only on disposable copies. See the [incident API contract](docs/incident-api.md) for v1 compatibility, v2 fields and replay rules.

Use **SOS & Incidents** at `/coordinator/incidents`. Filter by case/report ID, permitted location, reported category, first receipt (UTC), delivery, assignment and rescue. Select a row with its checkbox and follow its ID to inspect it. Filters and selection survive returning from detail in the same session. Private text stays in memory. **Newly received** uses the first accepted receipt, today in UTC unless filtered. The two date inputs include both displayed days; the service uses an exclusive upper bound. Time since first receipt is measured at the server observation time. Corrections do not restart it. Unsupported counts and decisions remain unavailable.

**Add incident · Synthetic** requires an enabled channel and one authorised creation scope. Enter synthetic information only, confirm coordinates and review before submitting. A receipt confirms delivery only. After an uncertain result, retry the unchanged submission. Avoid starting a second report. Drafts and retry envelopes exist only in the current page session; they do not survive reload or forced sign-out. A rejected edit can be reviewed again. The original synthetic submitter can correct eligible reports with a reason. On conflict, reload and compare the accepted revision with the draft, then review again. Overview, Household, Assistance Needs and History separate source information, current reports, verified needs and events. No public intake, map picker, AI, operational assignment or resolution actions are enabled here.

UI checks use `no-ai-design-slop` for hierarchy, `tailwindcss` for responsive layout, `beautiful-shadows` for the account menu, and `browser` and `workflow-progress-screenshots` for visual review. Representative WCAG contrast ratios calculated from the workspace tokens (light/dark): supporting text on selection 5.56/7.30, delivery badge 6.97/8.41, synthetic badge 7.12/8.76, input boundary against canvas/card 3.60/6.10 and focus outline on selection 4.75/5.62. The mobile header places breadcrumbs below the account controls.

**Phase 2 verification (2026-12-28):** 71 disposable PostgreSQL tests, 76 dashboard tests and all 6 Chromium journeys passed. ESLint, type checking and production build passed. Vite reported a chunk-size advisory and Pytest reported a Starlette TestClient deprecation warning. The incident browser journey checks reviewed intake, exact replay, unrelated-scope isolation, search restoration, correction and conflict history. Regression tests include malformed detail refreshes and reuse of a rejected message ID with a corrected version. During conflict recovery, untouched fields adopt the latest revision; choose between competing edits and review again with a fresh message ID.

After a record denial the dashboard clears the draft, detail and directory selection. **Try again** requires a fresh read. After a confirmed correction, **Retry loading incident** repeats only the read if the service is temporarily unavailable. History shows the attempted message ID, expected version, proposed categories and people count only to the original submitting coordinator while eligible to correct the case. Rejected text, contacts and coordinates are excluded.

Choose **Appearance → Light, Dark or System** in the account menu. The selection persists across reloads. The directory combines unavailable counts in one notice and keeps the case ID visible during horizontal scrolling. Chromium checks the directory at 14 widths from 320 to 1920 CSS pixels, including the expanded sidebar at 1024 px. The screenshot run also captures 1024×800.

The three Phase 1 follow-ups have regression coverage: `e2e/narrow-header.ts` checks focus, overlap and overflow on account creation, intake and detail at 320, 360 and 390 CSS pixels; `auth.spec.ts` and `sos-intake.spec.ts` exercise both sign-out controls with unsaved drafts; `live-incidents.test.tsx` and Chromium check rendered status labels. The former mobile header overlapped the account controls; the revised breadcrumb occupies its own row. Local evidence in `dashboard/playwright-report/qa/` includes `before-mobile.png`, `pass-mobile.png` (synthetic fixtures), and the live directory, selection, review and detail in both themes. Set `REACH_E2E_SOS_SCREENSHOTS=1` for the browser suite to regenerate the live captures at 1280×720 and 360×800. The wide desktop table scrolls within the results area; phones stack labelled fields. These checks cover Chromium and synthetic records only.

#### Phase 2 performance check (SRS §5.1)

From `backend` with Docker and the browser dependencies installed, run the separate benchmark:

```powershell
.\.venv\Scripts\python.exe tests/run_postgres.py .venv/Scripts/python.exe -m tests.run_browser --performance
```

Five separately authenticated coordinators share 100 current unresolved synthetic cases created through FastAPI in disposable PostgreSQL. These represent the active workload; the dashboard still has no authoritative active-case count. An extra case in another scope checks isolation. Three rounds start all five users together for each action. Timing runs from UI action through successful service response and correct rendered results. Every sample must finish within 2,000 ms.

| Interaction | Samples | Median | Maximum |
|---|---:|---:|---:|
| Category filter, count and first page of IDs | 15 | 562.6 ms | 1,123.6 ms |
| Open case and inspect separate statuses | 15 | 405.1 ms | 542.5 ms |

2026-12-28: all 30 passed on Windows 11, Core i7-11800H, 8 GB RAM, Docker PostgreSQL 18.7 and headless Chromium 158 at 1280×720. Raw samples: `dashboard/playwright-report/performance/**/incident-performance.json`. This measures warm loopback interactions only; sign-in, cold starts, remote networks and larger workloads are outside this check.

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

## Dashboard development (native fallback)

- Repository: https://github.com/akash-1724/REACH
- Windows checkout: `C:\Projects\REACH`
- Dashboard: `dashboard/`
- Environment: Native Windows with Git and Node.js 26 (includes npm)
- Stack: React, TypeScript, Vite, Tailwind CSS, and shadcn/ui (Radix, Nova)

### Setup

At `/`, the public welcome page links to staff sign-in at `/login`. Use only provisioned synthetic accounts. After login, server permissions determine the landing page: coordinator overview, user management, or personal profile. Existing `/dashboard` bookmarks continue to work. The connection indicator checks API and database readiness independently of your session.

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
