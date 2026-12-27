# Tasks

Apply only in the loopback synthetic environment. The Android change and the four deferred authentication security tasks remain untouched.

## 1. Persistent case records and authorization

- [x] 1.1 Extend the Alembic chain with household ownership and scope relationships, incident, source report/revision, intake message/receipt, need snapshot and append-only case history models. Verify disposable PostgreSQL upgrade, downgrade and re-upgrade, uniqueness/foreign keys, identity preservation and distinct creation/receipt timestamps. Document rollback data loss.
- [x] 1.2 Extend the existing grant mapping and service scope checks. Seed synthetic affected-individual and disaster-coordinator identities in two distinct record scopes through controlled development setup. Test direct API denial, account admin without incident access, unlinked caregiver and wrong-household writes, and no cross-scope data or counts. Document the scope setup and deny-by-default behavior.

## 2. Intake, receipt and correction

- [x] 2.1 Add the versioned request/receipt DTOs, initial intake transaction and authorized receipt lookup. Test bounds, manual multi-category input, invalid locations/household data, safe errors without writes, distinct IDs for similar reports, persisted provenance after process restart and commit failure without an acknowledgement. Document the envelope and receipt with synthetic examples.
- [x] 2.2 Add concurrent idempotency, content-conflict detection and version-checked corrections. Test lost-response retries, original receipt after a later correction, conflicting message and report-version reuse, simultaneous competing corrections, and rejected attempts preserving current case data. Verify outcomes and history against real PostgreSQL rather than only in-memory fixtures.
- [x] 2.3 Add the disabled-by-default synthetic coordinator route backed by the same intake service. Test disabled, signed-out, denied, incorrect Origin and correct-scope flows; verify synthetic provenance, actor and receipt. Document loopback-only activation and no reporter impersonation.

## 3. Live case dashboard

- [x] 3.1 Add authorized case list/detail/source/history read contracts and stable, scoped search/filter/paging. Test deterministic order and scope-before-count, independent state axes, minimized list fields, historic source data and conflict reasons distinct from current values. Document response shapes and verification/duplicate-review boundaries.
- [x] 3.2 Integrate live incident routes, adapting the current incident UI and preserving account navigation. Test directory, filtering, pagination, details, history, both timestamps, loading/empty/error/retry and absence of preview rows or rescue controls with Vitest. Add the guarded synthetic submission form and test validation, receipt feedback and resubmission with stable IDs after a retryable failure.

## 4. Integrated functional verification

- [x] 4.1 Run PostgreSQL-backed Pytest, Vitest, Chromium Playwright and the dashboard production build. Through Vite/FastAPI/PostgreSQL, verify synthetic intake to receipt to case history, stale-write rejection, scoped search/detail, denied access and unchanged authentication and account workflows. Run strict OpenSpec validation and record dates, results and still-deferred requirements in README.
