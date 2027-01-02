# Design

## Context

The SRS and SDD distinguish an offline report from confirmed delivery. README, project-completion, team-handoff and the Android guides describe a synthetic loopback prototype. Preserve the four published coordination specs and all eleven existing changes, including uncommitted Android SOS and dashboard work. The working tree had 78 grouped status entries before planning. No tracked Compose stack, Dockerfile or applicable AGENTS.md was found. Create root guidance if still absent. Recheck before editing. A clean clone may lack the working tree's migration 0009 and Android flows.

| Source inspected | Baseline |
|---|---|
| backend/pyproject.toml and uv.lock | Python >=3.14,<3.15, FastAPI 0.168.5, Uvicorn 0.58.0, SQLAlchemy 2.1.10, psycopg binary 3.3.11, Alembic 1.20.1, pydantic-settings 2.16.4, Argon2-cffi 25.1.0, Authlib 1.10.0, HTTPX 0.29.0, joserfc 1.8.0, pytest 9.2.0 |
| dashboard/package-lock.json | React 19.3.1, TypeScript 6.0.3, Tailwind 4.3.5, Vite 8.4.4, Vitest 5.1.2, ESLint 10.17.0, Playwright 1.65.0. Choose Node 26 matching observed 26.15.0 and the engine ranges. Verify image availability and npm engine checks before pinning. |
| backend/tests/run_postgres.py and migrations/versions | postgres:18, linear 0001_identity through 0008_google_auth to 0009_household_consent by source inspection. No live database inspected. |

Read-only host snapshot on Windows build 26300. Docker Desktop CLI plugin 4.103.0, client and Linux engine 29.10.2, Compose 5.8.1, WSL 3.0.5. About 112 GiB free on C. No running containers or listeners on 5173, 8000, 5432 or 18138 observed. Private backend environment contains Google settings. Never copy them automatically. No missing core tool observed. Verify actual Desktop build, WSL integration, virtualization, image access, Docker disk budget and Compose features during setup. No performance figures measured.

## Goals / Non-Goals

Make one clone independently usable by each teammate with GitHub Desktop and Docker Desktop. Preserve native tooling, module ownership and OpenSpec review. Exclude production, LAN, Kubernetes, caches as services, queues, model downloads and product work. Reserve profile names ml and simulation in documentation only. Add DistilBERT/E5 inference or SimPy services and menu items only after real entry points and requirements exist.

## Decisions

### Container architecture and startup

```mermaid
flowchart LR
  db[PostgreSQL 18] -->|healthy| migrate[One shot Alembic]
  migrate -->|exit zero and head verified| api[FastAPI]
  api -->|ready| web[Vite]
  browser[Browser] -->|5173| web
  web -->|proxy| api
  android[Host ADB reverse] -->|8000| api
  dbtest[Disposable PostgreSQL] --> pytest[Backend checks]
  dbtest --> browsercheck[Browser checks]
  ui[Dashboard checks]
```

Arrows from database to applications are readiness gates. Test jobs run in separate projects, each database consumer gets a fresh database. Standard mode retains db, api and web. Backend and Android modes omit web. Test tools never start by default.

Use root compose.yaml, service Dockerfiles and narrow build contexts with .dockerignore. Pin reviewed Linux image digests and uv version after a build check. Use slim Python 3.14, uv sync --locked --no-dev into /opt/venv, add dev group for tests. Use Node 26 with npm ci and lockfile-matched Chromium in a browser-only target containing Python and Node. Cache downloads with BuildKit and copy manifests before sources. Use non-root runtime users with owned writable paths. Mount source subdirectories and required config files only. Keep node_modules image-local and build outputs ephemeral. Exclude .env*, .reach-account.local, Git metadata, venv, node_modules, generated reports, APKs, dumps and caches. Compare manifest and image inputs on start and restart, rebuild affected services and recreate them on changes. Refuse inconsistent locks. Retain native commands.

Use reach_api.__main__ semantics with a development reload entry using an importable application factory and Uvicorn reload directories limited to reach_api. Preserve validation, disabled proxy headers and access logging. Use Vite HMR through the browser port. Prefer file events, enable scoped polling on Windows if needed. Test edits across mounted paths including new files. Document slower Windows shared folders and polling CPU cost.

### Networking and configuration

| Caller | Destination | Constraint |
|---|---|---|
| Browser | http://127.0.0.1:5173 | Relative /api/v1 requests, no browser Docker DNS |
| Vite | http://api:8000 | Server-only REACH_API_TARGET, preserve Origin, Host and cookies |
| Host and ADB | http://127.0.0.1:8000 | Publish only on 127.0.0.1 |
| API and migration | db:5432 | Private data network, postgresql+psycopg URL with encoded credentials |

Use a project-private frontend bridge and an internal data network shared only with authorized database consumers. Allow outbound provider traffic from API when required. No host networking. Native settings.py enforces loopback bind and browser origin together. vite.config.ts guards target, server and preview. Keep native guards. Add a dedicated container entry/config allowing only fixed internal 0.0.0.0 listeners and exact service target inside the isolated project. Never bypass origin validation, set wildcard allowed hosts or enable cross-origin credentials. Keep preview native. Validate merged Compose publications before launch and check live bindings. Reject wildcard publishing, external networks, unsafe overrides and remote Docker contexts. Keep synthetic intake disabled by default and subject to explicit local authorization. Test negative cases before accepting this exception.

Generate ignored per-clone configuration from root .env.example with random project ID, unique cryptographic database password, user, database, host ports and explicit local HTTP mode. Validate values without executing env text. Use exclusive creation and offer additive repairs with consent. Never rotate secrets on rerun. Pass only required variables per service, exclude secrets from arguments, build layers, client bundles, logs and displayed Compose output. Do not read backend/.env. Existing volumes retain their initialized credentials. Diagnose any mismatch and require explicit recovery.

Set REACH_BROWSER_ORIGIN to the exact dashboard origin even in API-only mode. Set REACH_INSECURE_LOOPBACK explicitly for this HTTP workflow. Preserve idle 1800 and absolute 28800 seconds and existing cookie attributes. Google remains off unless explicitly configured. Derive the registered redirect from the exact origin plus /api/v1/auth/google/callback. Default is http://127.0.0.1:5173/api/v1/auth/google/callback, distinct from the documented 5174 example. Require matching registration after port changes and full dashboard mode for browser OAuth. Never embed credentials in Android.

Detect ANDROID_HOME, ANDROID_SDK_ROOT, standard SDK paths and PATH. Enumerate adb devices -l, explain unauthorized and offline states, select serial explicitly when ambiguous. Check host /api/v1/health/ready then inspect reverse --list and use adb -s SERIAL reverse --no-rebind tcp:8000 tcp:HOST_API_PORT. Reuse exact matches and remove only mappings created by this session. Build debug and test APKs with -PreachApiPort=8000 and -PreachBrowserOrigin=http://127.0.0.1:5173 adjusted for selected web port. Android otherwise derives Origin from API port. Run LoopbackReadinessTest with reachLive=true. Use the same process for authorized USB. Direct 10.0.2.2 conflicts with current loopback URL policy, so keep reverse and document that limitation. No emulator autostart or changes to Room, WorkManager, session storage or reporting.

### Persistence and schema ownership

Use a project-scoped named volume at /var/lib/postgresql covering PGDATA /var/lib/postgresql/18/docker per the [official PostgreSQL image](https://github.com/docker-library/docs/blob/master/postgres/README.md). Initialize only empty volumes. Default has no database mapping. Offer an explicit db-client Compose override publishing the same db on 127.0.0.1 only. Never create a second writer on the volume.

Gate migrate on pg_isready then authenticated SQL. Recreate one-shot migrate on each start under a per-project launcher lock. Acquire a bounded PostgreSQL advisory lock on a retained connection across graph inspection, alembic upgrade head and verification. Fail on competing heads, unknown or newer database revision, lock timeout or upgrade error. Print revision IDs and owner guidance. Stop dependent project services before upgrades, never use stale successful jobs. Gate API on service_completed_successfully and web on service_healthy. Check /api/v1/health/live separately from /api/v1/health/ready and verify actual schema head. Bound waits and surface sanitized diagnostics. On outage report degraded status and recheck readiness after recovery.

Assign one migration integrator in GitHub Projects. Pull before revision creation, coordinate parent and ordering with feature owners, review any merge revision separately and test both upgrade paths. No new schema revision for Docker.

Backup-REACH writes a UTC timestamped custom-format pg_dump through a container file and binary-safe copy into ignored restricted backups. Check exit status, checksum and pg_restore --list before final rename. Restore into a fresh disposable database with pg_restore --exit-on-error and compare revisions, counts, keys and relationships for accounts, grants, households, cases, history and SOS receipts. Never print records. Require target identification, pre-backup and explicit confirmation before any destructive switch. For optional native transfer use an approved synthetic snapshot, compatible dump tools, separate empty volume, restore and compare before upgrading and validating again. Keep original untouched. Roll back by stopping the project and returning to native settings or the prior compatible image and volume pair. Never downgrade or run older code on a newer schema.

### Team workflow and verification

Root Setup-, Start-, Stop-, Restart-, Check- and Backup-REACH.bat wrappers resolve quoted paths relative to themselves and delegate to scripts/. Use ordinary user privileges and leave machine policy alone. Setup checks prerequisites and conflicts before writes. Distinguish this project's healthy listeners from foreign ports. Offer an alternate port without killing anything. Report URLs and open the browser only after readiness. Offer interactive python -m reach_api.manage bootstrap USER with hidden input, then provision with operator and role. Follow team-handoff scoped SQL only on explicit opt-in. No default users, incidents or statistics.

Start menu in order covers full start, backend only, Android connection, tests, status, logs, restart, stop, backup and exit. Remember mode for restart. Stop preserves volumes. GitHub Desktop clone → Setup → Start → edit → pull reviewed changes → Restart → Check. Preserve local edits and never automate Git resets. Document portable setup and equivalent docker compose up, run, logs, ps and stop commands including fresh migration orchestration.

Use unique test project IDs and disposable PostgreSQL storage without development credentials or volumes. Preserve reach_test_ and empty-database checks. Supply REACH_TEST_DATABASE_URL through a tightly validated test-only adapter in place of run_postgres.py spawning Docker. Keep native runner intact. Run tests.run_browser with its generated credentials, fixture provider, local ports and both Playwright webServer processes together inside the browser job. Separate dashboard job runs npm test, lint, typecheck and build. Test failures propagate. No daemon socket or nested Docker. Limit concurrency on small machines and clean only owned ephemeral resources.

## Risks / Trade-offs

Internal listeners require isolation and negative exposure tests. Lock drift and branch-specific schemas can block startup safely. Windows polling and browser images cost resources. Measure cold and warm timings, image bytes, idle and active memory by mode with hardware, cache state and commands recorded. Keep native fallback until a fresh clone succeeds. Distinguish local tests, second-machine checks, provider credentials and physical USB evidence.
