# Local Docker verification

These results describe the combined working tree. The Docker-only branch starts from GitHub main at 4672468 and includes migrations through 0008. The optional Android SOS and populated transfer rehearsals require the separate SOS change, including its test fixture updates. Use a separate checkout and volume for each branch to avoid running older code against a newer schema.

## 2027-01-02 14:30 IST

Baseline 46724685ec7e9c9715302b87152c8aa6a86f3ff56b029d8b7cb9d0ac1d9cd2e5 plus working tree changes in Android, dashboard, backend, docs and OpenSpec. HEAD tracks through 0008_google_auth. The Android SOS change supplies uncommitted 0009_household_consent and corresponding models. The operational overview also includes uncommitted source and tests. Review these together before claiming a fresh clone can exercise those workflows. Native Alembic reported one head. The existing native health outage test passed (one integration case excluded). No new revision required.

Ownership follows contributor-guide. Backend owns schema and identity, dashboard owns Vite and browser behavior, Android owns device builds and reporting. Assign one backend migration integrator in GitHub Projects before concurrent schema work. Individual names have not been assigned here.

Docker Desktop Linux engine 29.10.2 and Compose 5.8.1. Python 3.14.11, uv 0.14.0, Node 26.15.1. Image inspection showed non-root UID 1000 and no host .env, .venv, database dump or dashboard private account file under /app. The build reused cached dependencies. Setup created a separate ignored configuration and project volume. PostgreSQL 18 reported /var/lib/postgresql/18/docker. The migration verified 0009 and API and proxied readiness passed. Administrator creation was skipped. A timestamped custom dump of this empty development schema restored to a separate temporary database at 0009. This does not establish record-level transfer of populated data.

## 2027-01-02 14:38 IST

- Both volume recreations preserved the PostgreSQL system identifier. The db-client override exposed only 127.0.0.1 port 5432. Returning to ordinary Compose removed the publication. While PostgreSQL was stopped, API liveness returned 200 and readiness 503. Recovery returned 200. Native settings still rejected a wildcard bind. Uvicorn detected a temporary source edit and Vite served both versions of an edited module. The probes were removed.
- Repeat setup completed in 40.06 seconds with the same private configuration hash. A second source copy in a path containing spaces refused occupied port 8000. With ports 15173 and 18303 it started in 34.61 seconds using cached layers. This was a working tree copy, not an independent GitHub clone. It ran its own isolated volume. The second project was stopped without deleting its volume.
- A pseudo-terminal in that copy verified password echo was off, first bootstrap succeeded, second bootstrap failed and coordinator provisioning succeeded. Zero scopes and incidents existed by default. An incorrect Origin returned 403. Login, session lookup, logout and subsequent lookup returned 204, 200, 204 and 401. API outage returned proxy 502 then 200 after recovery. Two synthetic accounts remained after restart. The primary project still had no accounts.
- Isolated PostgreSQL pytest passed 114 cases in 153.31 s with two deprecation warnings. Vitest passed 110 cases across nine files. ESLint, TypeScript and production build exited zero with a chunk-size advisory. Subsequent migration checks covered repeat upgrade, lock contention, competing heads, rollback after a failing revision and refusal of an unknown newer revision. The isolated job guard rejected a nonempty database and a development URL. Separate test projects ran concurrently without a Docker socket mount.
- Docker image inspect reported 332476731 bytes API, 670023991 bytes PostgreSQL and 997497284 bytes web. During dashboard tests Docker stats showed 168.1 MiB API, 54.46 MiB db, 268.1 MiB web and 969.7 MiB dashboard test container on a 3.68 GiB Docker allocation. These are point samples. Cold downloads, idle and reduced-mode measurements remain outstanding.

## 2027-01-02 14:48 IST

- Launcher preflight checks used isolated temporary directories and controlled input for unavailable Linux engine, remote context, missing Compose flags, insufficient disk, duplicate or unexpected settings, absent and unauthorized devices, offline devices and multi-device selection. A separate process without Docker on PATH refused setup. The real second project exercised port conflict detection. POSIX setup passed a shell syntax check only.
- Windows HMR delivered a WebSocket update for a temporary module. A lockfile byte change in the isolated copy reran npm ci (553 packages). Wrong Vite target rejected. Google availability false in ordinary mode. Chromium used a synthetic Google provider. No live OAuth credentials tested.
- Chromium 17/19 on the full isolated run. Authentication, synthetic Google, incident intake, scope boundaries, review recovery and alert acknowledgement passed. On fresh isolated retry administrator confirmation passed. Overview failed again at dashboard/e2e/overview.spec.ts line 16 while locating Scope, also seen on native. Do not count the full run as green. The first browser build needed libatomic1. A test-only service check now recognizes the exact isolated PostgreSQL host instead of requiring the native loopback fixture.
- scripts/check-transfer.ps1 ran the existing Android report history scenario on isolated PostgreSQL 18. A custom dump restored into a second empty database. Row counts and ordered contents matched across the ten checked tables, including grants, report revisions and intake receipts. The source compared identically on return. No native database was accessed.

## 2027-01-02 14:52 IST

Windows host i7-11800H, 16 logical processors and about 7.7 GiB visible RAM. First launcher setup log covered about 37 seconds with images pre-pulled and build cache primed. Repeat setup took 40.06 seconds under concurrent testing. Neither includes downloading Docker or a clean image cache. Docker images reported approximately 332 MB each for API and migrate (shared layers), 998 MB web, 342 MB backend tests, 997 MB dashboard tests and 2.06 GB Chromium tests. Docker stats point samples after standard readiness without an active user were 29.38 MiB database, 165.3 MiB API and 102.2 MiB web. After Android readiness in reduced mode the database used 29.34 MiB and API 165.9 MiB. Samples exclude host tools and are not capacity recommendations.

REACH_API_37 emulator-5554 ran LiveReportingTest through the Compose android-test profile. The initial system UI cold-start delay cleared. Owner and caregiver sign-in, household edit, grant approval, delegated report, receipt, history and withdrawal passed. PostgreSQL showed one incident, one intake message and one revision. LoopbackReadinessTest passed separately against regular Android launcher mode. ADB reverse was empty after cleanup. The test emulator was closed. Successful native offline replay evidence predates Compose and is excluded from this result.

Backup verification used an owner-restricted Windows dump. Declining restore returned failure without restoring. A truncated copy with the old checksum was rejected. Confirmed restore of the intact file reported 0009. Test-only databases and networks were removed after the jobs. Development volumes were retained.

## 2027-01-02 14:53 IST — review checkpoint

Windows PowerShell launched from outside the repository exercised menu 1, 5, 6, 7, 5, 8 and 10. Both checks passed, restart returned to full mode, and the captured log did not contain the generated password. Startup, backup, tests and Android were also run separately. No running project containers remained. Git ignored local credentials, launcher state and backups. The only dashboard edit for this work is the guarded Vite configuration. Native start and test paths remain. git diff --check passed, Compose configuration parsed, and strict validation passed 16/16.

Pending evidence by task

- 4.1 and 4.2 — remaining menu selections through the double-click path and actual automatic browser opening. Interactive browser launch was suppressed for scripted runs.
- 5.2 — repeat the full offline restart, automatic sync and coordinator verification in a single Compose scenario. Only the online journey ran in this pass.
- 5.3 — no authorized physical USB device connected.
- 6.3 — repeatable Overview locator timeout in parallel dashboard work. Test clean interruption of the entire browser job as well as application outages. The full browser run preceded the final empty-database entry guard, which passed separately on migration and Android jobs.
- 7.1 — quickstart written. A teammate has not walked through it.
- 7.3 — current work and required Android SOS sources are uncommitted. The isolated copy did not establish clean GitHub clone, second machine or macOS/Linux desktop acceptance.

Keep the change open. Do not archive or publish until reviewed.
