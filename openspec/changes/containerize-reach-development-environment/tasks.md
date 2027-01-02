# Tasks

## 1. Protect the baseline and prepare configuration

- [x] 1.1 Record reviewed commit, uncommitted dependencies, native smoke results, actual Alembic heads and module owners. Confirm no application schema change is needed.
- [x] 1.2 Add root .env.example, .gitignore and context-specific .dockerignore rules. Verify Git and image contexts exclude credentials, local accounts, exports, volumes, build outputs, caches, models and datasets.
- [x] 1.3 Implement portable missing-only configuration generation and Windows preflight. Test unique project names and secrets across clones, repeated setup, malformed files, Docker unavailable, insufficient disk, incompatible Compose, remote engine and occupied ports.

## 2. Establish persistence and migrations

- [x] 2.1 Define compose.yaml networks, PostgreSQL 18 health checks, initialization and named volume. Inspect actual mount, default unpublished port and optional loopback-only db-client override. Recreate and compare data.
- [x] 2.2 Build locked backend runtime and test targets. Verify Python, uv, Linux dependencies, separate virtual environment, non-root permissions and cached rebuild.
- [x] 2.3 Add serialized one-shot migrate with authenticated readiness, revision checks, bounded lock and dependent startup gates. Test clean, existing, repeat, simultaneous, divergent, newer and failed upgrades on isolated databases.
- [x] 2.4 Document migration ownership, pull and merge review. Demonstrate failed upgrade recovery without automatic downgrade.

## 3. Connect the application

- [x] 3.1 Implement restricted container API entry, source reload and health probes. Test live versus ready through database outage and recovery. Preserve native bind rejection.
- [x] 3.2 Build locked dashboard image, isolated modules, Vite service proxy and HMR. Verify Windows edits, spaces in paths, conditional polling, changed locks and production build.
- [x] 3.3 Validate merged configuration and actual listeners. Test browser login, reload, logout, denied origins, wrong targets, Google disabled and synthetic provider callbacks on default and alternate ports. Record real OAuth separately.
- [x] 3.4 Exercise scoped incident management, verification and alerts. Confirm no implicit synthetic intake, operational seed or unauthorized access.

## 4. Deliver launchers and recovery

- [ ] 4.1 Add Setup-REACH.bat, Start-REACH.bat, Stop-REACH.bat, Restart-REACH.bat, Check-REACH.bat and Backup-REACH.bat delegating to scripts/. Exercise all ten menu choices from another directory without elevation or policy changes.
- [ ] 4.2 Verify startup waits, failure exits, redacted logs, mode-aware restart, URL display, browser opening, safe stop and port ownership. Confirm two independent clones with separate ports retain data.
- [x] 4.3 Offer interactive bootstrap and optional operator provisioning. Verify hidden input, duplicate bootstrap refusal, role and scope isolation and empty default workspace.
- [x] 4.4 Implement binary-safe timestamped backup and disposable restore checks. Test truncated dumps, failure reporting, protected output and confirmation refusal.
- [x] 4.5 Rehearse optional import from a disposable native-equivalent synthetic source. Compare accounts, households, grants, cases, history, receipt IDs and revisions. Rehearse rollback with original data intact.

## 5. Verify host Android

- [x] 5.1 Add SDK discovery, serial selection, safe reverse setup, origin and port instructions and readiness diagnostics. Test no device, unauthorized, offline, multiple devices, existing mappings and cleanup.
- [ ] 5.2 On REACH_API_37 verify readiness, both account roles, session restoration and logout against Compose. Test offline SOS, restart, automatic delivery, matching receipt, exactly one dashboard case and coordinator verification with the available Android change.
- [ ] 5.3 Record USB verification only on an authorized physical device. Document emulator host alias limits and native fallback.

## 6. Isolate regression jobs

- [x] 6.1 Add optional backend-test, dashboard-test and browser-test services and isolated disposable PostgreSQL per consuming job. Reject development URLs, nonempty targets and cross-project mounts. Exercise parallel runs without Docker socket access.
- [x] 6.2 Run full PostgreSQL pytest and migration suites, Vitest, ESLint, typecheck and production build. Record totals and demonstrate failure exit propagation.
- [ ] 6.3 Run Chromium through tests.run_browser with matching browser dependencies and synthetic Google fixture. Verify outage recovery and cleanup on interruption. Compare any existing failures to native baseline.

## 7. Onboard and review

- [ ] 7.1 Write docs/team/docker-quickstart.md with official installation links, WSL setup, GitHub Desktop clone and pull, setup, daily menu, account creation, Android, troubleshooting and recovery. Walk through with a teammate.
- [x] 7.2 Update README, team handoff, contributor guidance and AGENTS.md. Provide maintainer topology, Linux and macOS equivalents, container test commands, backup, restore, rollback, migration ownership and GitHub Projects coordination. Preserve existing module and OpenSpec rules.
- [ ] 7.3 Verify a fresh clone without host Python, Node or PostgreSQL. Repeat setup, cold start, update, restart and stop. Record independent second-machine and cross-platform results or exact blockers.
- [x] 7.4 Measure per-image sizes, initial setup and warm startup times, idle and active memory for standard and reduced modes. Record hardware, workload, caches, tools and observed limits.
- [x] 7.5 Audit secrets, data preservation, native fallback and project boundaries. Run git diff --check and strict OpenSpec validation. Publish evidence with actual passes, failures and unrun checks before review.
