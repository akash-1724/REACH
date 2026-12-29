# Tasks

## 1. Versioned synthetic intake and storage

- [x] 1.1 Add the strict synthetic v2 request schema, bounded reporter/source, emergency, hazards, location and household fields, explicit unknowns and conditional correction reason. Document the v1/v2 field contract. Test valid and invalid shapes, coordinates, accuracy, assisted relationships, quantities, categories, timestamps and redacted validation errors.
- [x] 1.2 Add nullable revision metadata to SQLAlchemy and an Alembic revision following `0003_sos_cases`. Extend `test_sos_migration.py` to upgrade existing v1 data, verify unchanged originals, receipts and history, and exercise downgrade on a disposable copy. Document deployment order, rollback limits and the default-disabled flag in the README.
- [x] 1.3 Integrate v2 into the existing synthetic writer, retaining ordinary and synthetic v1 behaviour. Enforce live grants, origin, enabled channel and exactly one eligible creation scope. Test missing and multiple scopes, disabled intake, stale sessions, actor/source separation, v2 rejection on ordinary intake and zero partial writes after rollback.
- [x] 1.4 Extend replay and correction handling to cover all v2 content, owner and scope checks, next revision, expected case version and a reasoned event in the same transaction. Test authorised v1 replay after upgrade, v2 replay after restart, changed messages, competing edits, duplicate deliveries, disabled access and preservation of originals and response states in `test_sos_intake.py`.

## 2. Scoped incident queries

- [x] 2.1 Extend the existing list and detail projections with permitted summaries, original/current structured data, first and latest receipt, observation time, stable history order and separate creation/correction eligibility. Test legacy unknowns, contact minimisation, unrelated scopes, non-owner readers, administrator denial and missing-case parity.
- [x] 2.2 Share scope-first filtering across the existing GET and read-only `POST /api/v1/incidents/search`. Document date bounds, separate response filters, sort keys, tie-breakers and page limits. Test literal ID/location matching, combined filters, invalid inputs, stable pagination, legacy query compatibility, same-origin policy, no-store responses and absence of contact matching or private terms in logs.
- [x] 2.3 Return distinct matching totals and Newly received with its UTC period from a consistent scoped snapshot. Test midnight boundaries, selected ranges, overlapping categories, corrections, page-size independence, empty scopes and unavailable future metrics. Document the first-receipt clock and card drill-down semantics.

## 3. Shared shell and navigation

- [x] 3.0 Use the relevant design skills listed in `design.md` to apply the light workspace palette and shared typography, spacing, selection and status treatments. Verify representative elements in both themes against the specified contrast ratios and record skills used and measured results.

- [x] 3.1 Give nested breadcrumbs a separate narrow row in `dashboard-shell.tsx`. Add Playwright assertions for visible focus, non-overlapping titles and account controls, and no page overflow at 320, 360 and 390 CSS pixels on account creation, incident intake and detail. Retain desktop collapse and drawer focus tests.
- [x] 3.2 Extend the draft guard to voluntary sign-out through both shell controls. Test stay/discard, cancel, link, Back and unload with account and incident drafts; verify a single prompt, preservation on failed logout, and immediate clearing on forced expiry or lost access without resubmission.
- [x] 3.3 Retain permission-based routing and `/dashboard/incidents` aliases. Add route tests for list, synthetic and detail bookmarks with queries and fragments, denied direct entry, grant revalidation and clearing protected data when the principal changes.

## 4. Directory and case inspection

- [x] 4.1 Connect the searchable directory to the scoped API. Implement accessible selection, refresh, clear, sort, server paging and result count. Test late responses, page reset, private terms held only in memory and restoration through browser Back, breadcrumb and sidebar after inspection.
- [x] 4.2 Render the specified columns, scoped summary cards, date drill-down and labelled time since first receipt. Test confirmed zero, unknown or inconsistent time, unavailable metrics, unfiltered and filtered empty copy, stale timestamp, loading, failure and retry. Verify unsupported actions, links and filters are absent.
- [x] 4.3 Build keyboard-accessible Overview, Household, Assistance Needs and History tabs. Assert rendered delivery, verification, assignment, rescue, case and synthetic labels in Vitest and Playwright. Check original versus current revisions, reported versus verified needs, actor, source, timestamps, conflict reasons and stable chronology. Document directory and detail behaviour in the README.

## 5. Reviewed submission and corrections

- [x] 5.1 Connect Add Incident to backend eligibility and the explicitly synthetic route. Build reporter, emergency, location and household sections with required indicators, inline feedback, manual entry, review, edit and cancel. Test assisted reports, unknown needs, coordinate reconfirmation, draft protection and unavailable intake without fallback.
- [x] 5.2 Freeze each reviewed envelope, disable duplicate submission and verify receipt identity, versions and timestamps before success. Test timeout, malformed or mismatched receipt, exact retry, recoverable validation, unconfirmed delivery and cache refresh. Verify the receipt links to its scoped case without implying rescue acceptance.
- [x] 5.3 Add owner-only synthetic correction with reason, fresh message ID, stable report ID, next version and expected case version. Test successful history update, ineligible sources, preserved draft comparison after 409, required reload and renewed review. Document retry, conflict recovery and in-memory draft limits.

## 6. End-to-end verification

- [x] 6.0 Use the browser and screenshot skills to capture and inspect the directory, selected row, intake review and incident detail at desktop and narrow widths in light and dark modes. Record before/after evidence and verify focus, selection, labelled statuses, contrast and legibility before sign-off.

- [x] 6.1 Run `npm.cmd test` and `npm.cmd run build` from `dashboard`. From `backend` run `.\.venv\Scripts\python.exe tests/run_postgres.py .venv/Scripts/python.exe -m pytest -q` and `.\.venv\Scripts\python.exe tests/run_postgres.py .venv/Scripts/python.exe -m tests.run_browser`. Verify the real loopback journey from sign-in through reviewed intake, replay, scoped search, correction and history, including unrelated-scope isolation and account regressions.
- [x] 6.2 Record actual suite counts, browser dimensions, remaining limits and evidence for all three Phase 1 findings in the README. Check each workspace scenario against the recorded results and run `openspec validate expand-sos-and-incident-management --strict`.

## 7. Phase 2 corrective work

- [x] 7.1 C1/W1: invalidate denied detail and selection, retain confirmed receipts on transient read failure and test fresh reads without duplicate writes.
- [x] 7.2 W4: migrate and project minimal conflict evidence, render authorised History and test persistence, privacy, scope and idempotency.
- [x] 7.3 W2/S1/S3: adapt filters, consolidate unavailable counts, improve table navigation and verify responsive layouts including 1024 px.
- [x] 7.4 W3/S2: simplify entry copy, preserve safety notices, expose persistent appearance choices and test keyboard and theme behaviour.
- [x] 7.5 W5: run a reproducible 100-case, five-user filter and status benchmark and enforce the two-second maximum.
- [x] 7.6 S4: update roadmap and README evidence, run full suites, build and strict validation, and independently verify before archive consideration.
- [x] 7.7 W1/W4 review: reject incomplete detail refreshes and otherwise valid reuse of a rejected synthetic message ID. Test both and repeat verification.
