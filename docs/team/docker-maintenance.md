# Maintaining local containers

See the [design and dependency diagram](../../openspec/changes/containerize-reach-development-environment/design.md) and [verification record](docker-verification.md). Only run trusted project files against a local engine. Use explicit Compose files to exclude automatic overrides. Keep private credentials in the ignored root .env, outside build context. Plain ASCII letters, numbers, dots, underscores and hyphens are supported for values. Keep the generated project ID and database password stable. Restrict file access to your user. Never publish resolved Compose configuration or unredacted logs.

## Linux and macOS

With local Docker Compose, OpenSSL and a POSIX shell, run `sh scripts/setup.sh` for full mode or `sh scripts/setup.sh backend` for API only. Check free ports first. The script creates missing configuration once. Verify the dashboard and API URLs via the printed ports. If a launch is interrupted, remove only the empty .reach/start.lock directory after checking no launch is running. Use the same script for updates.

```sh
docker compose -f compose.yaml ps
docker compose -f compose.yaml logs --tail 60
docker compose -f compose.yaml stop
docker compose -f compose.yaml -f compose.client.yaml up -d --wait db
docker compose -f compose.yaml up -d --wait db
```

The last two commands enable then disable optional loopback database access. Stop app clients before changing mappings. PostgreSQL stores data in a project-specific volume mounted at /var/lib/postgresql. Credentials initialize only empty volumes. Never synchronize volumes. Use a new project ID and distinct ports per checkout. Ordinary startup builds before stopping clients, starts healthy db, runs a fresh migration, then starts API and optionally web. Keep the existing migration chain. Pull before authoring a revision, claim ownership in GitHub Projects and ask one integrator to resolve conflicting heads in a separate reviewed change. Verify upgrades from each parent on copies. Do not downgrade.

For optional Google login set REACH_ENABLE_GOOGLE_SIGN_IN=true with private client ID and secret. Register the exact dashboard origin plus /api/v1/auth/google/callback, by default http://127.0.0.1:5173/api/v1/auth/google/callback. Keep REACH_ENABLE_SYNTHETIC_SOS=false outside an authorized synthetic exercise. Vite proxies relative paths, only the server knows api:8000. Preserve the browser origin even on Android. Use `adb -s SERIAL reverse --no-rebind tcp:8000 tcp:8000` after checking existing mappings. Change only the second port for a different API host port. Pass -PreachApiPort=8000 -PreachBrowserOrigin=http://127.0.0.1:5173 and the reachLive instrumentation argument per the Android guide. Direct 10.0.2.2 is outside the current loopback contract. Inspect reverse --list and remove only your own matching mapping using reverse --remove tcp:8000.

## Isolated checks

On Windows use `powershell.exe -NoProfile -ExecutionPolicy Bypass -File scripts/reach.ps1 -Action Test`. This policy applies only to that process. For a single Linux or macOS job run this block once per choice of backend-test, dashboard-test or browser-test. A failed runner exits nonzero. Keep a unique project per invocation. If interrupted identify the exact test project with docker compose ls and repeat its down command. Never clean a development project this way.

```sh
(
  set -eu
  job=backend-test
  export TEST_PASSWORD="$(openssl rand -hex 32)"
  project="reachsuite$(openssl rand -hex 6)"
  suite() { docker compose --env-file .env.example -p "$project" -f compose.test.yaml "$@"; }
  trap 'suite down' EXIT
  suite run --rm --build "$job"
)
```

The jobs use disposable testdb storage or no database. Run sequentially on small machines. Browser images include both local web servers and Chromium. For outage checks use an isolated clone, stop only its db, verify /api/v1/health/live stays 200 and /api/v1/health/ready returns 503, then start db and verify readiness. Repeat stopping API and checking the proxy. Keep native tests as a baseline.

## Backup and restore

Windows Backup creates an ignored timestamped custom dump plus SHA256. Run `powershell.exe -NoProfile -ExecutionPolicy Bypass -File scripts/reach.ps1 -Action RestoreCheck -Dump backups/FILE.dump` only with a trusted backup. It checks the hash and restores into disposable PostgreSQL before reporting the revision. On POSIX use the following with default database names.

```sh
set -eu
umask 077
mkdir -p backups
file="backups/reach-$(date -u +%Y%m%d-%H%M%S).dump"
docker compose -f compose.yaml exec -T db pg_dump -U reach -d reach -Fc > "$file.partial"
docker compose -f compose.yaml exec -T db pg_restore --list < "$file.partial" >/dev/null
mv -n "$file.partial" "$file"
shasum -a 256 "$file"
```

For an approved local PostgreSQL import use pg_dump -Fc with a compatible client on the synthetic source without altering it. Keep the native instance intact. Verify checksums. In a separate checkout with new project ID and ports, start **only** an empty db before migration. Verify the target by name, then use `docker compose -f compose.yaml cp backups/FILE.dump db:/tmp/import.dump` and `docker compose -f compose.yaml exec db pg_restore --exit-on-error --single-transaction --no-owner --no-privileges -U reach -d reach /tmp/import.dump`. Remove only that temporary copy. Compare alembic_version and counts, IDs and relationships across account, household, caregiver_grant, incident, source_report, source_report_revision and intake_message. Check receipts and case history before and after upgrading the copy. Run the matching app and verify access. If any check fails leave the original active. Require a fresh backup, identified target and explicit operator confirmation before switching. Prefer switching checkout over overwriting data. Stop the new project and resume the previous matching code and volume or native setup to roll back. Never use down -v.

## Additional checks on Windows

- Run scripts/check-launcher.ps1 in a fresh PowerShell process for temporary configuration and preflight refusal tests. Run scripts/check-transfer.ps1 for the opt-in Android history transfer rehearsal on synthetic data. This requires the Android SOS backend fixtures. It compares ten populated tables in two disposable databases and reconnects to the unchanged source.
- To run the live reporting journey, stop any launcher-managed reverse mapping first. Build both APKs using the native wrapper with the default Android origin and port 8000 for this dedicated fixture. Boot REACH_API_37 yourself. With ANDROID_HOME set, run scripts/android-compose-check.ps1 -Serial emulator-5554 using the actual serial. It starts a fresh test database and a synthetic service on 127.0.0.1 port 18138. The dedicated service uses the Android test origin. Never use it with real accounts. Ordinary Compose development uses the dashboard origin as described above.
- RestoreCheck asks for YES before executing a trusted dump in an isolated database. Check the source of the dump as well as its hash. Do not run a dump from an unknown sender.
