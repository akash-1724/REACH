# Phase 3 acceptance record

Scope: [the four archived delta specifications](../openspec/changes/archive/2026-12-29-add-verification-priority-and-alerts/specs/).
This is a local, synthetic verification record. The change was archived after all 30 tasks were verified and the deltas were synced to the main specifications.

**Final follow-up, 2026-12-29:** 91 PostgreSQL tests, 105 dashboard tests,
14 Chromium journeys, ESLint, both TypeScript checks and the production
build passed. The dedicated rerun passed 75/75 interactions, maximum
1,068.5 ms. Starlette still warns about TestClient and Vite flags the
676.76 kB main bundle. See [timings and limits](../README.md).

On 2026-12-29 the initial runs passed 89 PostgreSQL tests, 92 dashboard
tests, 10 Chromium journeys, ESLint, both TypeScript checks and the production
build. Strict OpenSpec validation passed all nine items. The dedicated
benchmark passed 75/75 interactions, maximum 1,237.8 ms. An earlier
overlapping run exceeded two seconds three times; see the README for details.
The remaining warnings concern Starlette TestClient’s deprecated `httpx`
integration and Vite's 669.91 kB main bundle. Independent re-review cleared
the multi-member reversal and scoped directory changes.

SRS v1.1 §§4.3, 4.5 and 4.14 cover the manual parts of REQ-11–15 and REQ-21–25,
66–70. SDD §§1.4, 1.6 and 1.15 separate intake, review and follow-up.
Model inference, Android delivery and advanced hardening remain deferred.

## Follow-up evidence

Independent re-review found no remaining blockers in the revised route
gates, keyboard recovery checks or projection comparisons. The reviewer
inspected code and tests; suite execution is recorded separately.

- W1: `test_restore_future_source_cycle_does_not_inherit_newer_group_alert`
  checks the member’s original deadline and detection on both rows. The
  dashboard reads those fields without searching the anchor's history.
- W2: `test_overlapping_and_concurrent_override_receipts_record_effective_ranks`
  compares actual ranks before and after three-case moves and withdrawals.
- W3: `coordination.test.tsx` checks independent grants for verification,
  comparison, priority, policy and alert controls within the route gates.
  Independent review found that the original gates excluded three valid
  grant combinations. `authenticated-dashboard.test.tsx` now opens each
  deep link with read access and just one applicable action grant.
- W4: competing override submissions share a version. Only one wins.
  Dashboard tests cover exact policy replay and rejection of a follow-up
  draft for a replaced alert. The 320 px light Chromium journey drops a
  successful policy response and compares the retry body with the original.
- W5: `dashboard/e2e/dialogs.spec.ts` uses a separate scoped reviewer for
  each width/theme combination. At 320 and 390 CSS pixels in both themes,
  each of the 15 action types goes through required-reason validation,
  review, cancellation without a write, focus restoration, reopening and
  keyboard confirmation. The checks compare visual button order with Tab
  order and check horizontal overflow. Long dialogs scroll vertically.
  Capture names are `dialog-{kind}-{width}-{theme}.png`.
  The first expanded run passed 13/14 journeys: the lost-response assertion
  expected heading focus. The dialog focuses the error message instead.
  The corrected test requires error focus, then tabs to Cancel and Retry.
  The rerun passed all 14 journeys, including 60 action/width/theme
  combinations and exact replay of the committed policy command.

### Query profile (S1)

`backend/tests/test_coordination_profile.py` measures five warmed HTTP reads
per endpoint with 10 and 100 cases, a ten-row page and five confirmations
on one source. SQL counts include session and authorisation checks.

| Read | Statements before → after at both sizes | Median ms at 10 cases | Median ms at 100 cases |
|---|---:|---:|---:|
| Directory | 20 → 20 | 49.29 → 84.44 | 74.33 → 49.81 |
| Unchanged detail | 22 → 20 | 69.30 → 79.37 | 68.58 → 35.20 |
| Verification | 21 → 21 | 53.73 → 83.75 | 44.43 → 43.72 |
| Priority | 21 → 21 | 56.78 → 84.11 | 43.12 → 43.08 |

Detail reuses loaded categories; a distinct original revision still needs
its own category lookup. Exact reads construct only the selected row and
directory results omit history serialization. Timings varied, especially
at ten cases. Only the redundant query reduction was consistent. Scope-wide
source and event loading still grows with history. Before larger Phase 4
workloads, measure long histories, memory and query plans, then evaluate
paged history reads while retaining scope-wide ranks, versions and counts.
The overlapping override and linked alert tests compare full queue rows
against exact reads. `test_correction_conflicts_preserve_receipt_and_history`
checks that the original categories survive a correction to the current list.

## Evidence key

- **D**: `backend/tests/test_directory_coordination.py`, real PostgreSQL and live HTTP contracts.
- **S**: `backend/tests/test_sos_intake.py` and `dashboard/e2e/sos-intake.spec.ts`.
- **U**: `dashboard/src/reach/coordination.test.tsx` (isolated request and UI states).
- **I**: `dashboard/src/reach/live-incidents.test.tsx` and `authenticated-dashboard.test.tsx`.
- **B**: `dashboard/e2e/review.spec.ts` with an isolated coordinator and three reports submitted through FastAPI. Only the test intake clock is shifted to make deadlines reproducible.
- **L**: `dashboard/e2e/review-layout.ts` and local captures in `dashboard/playwright-report/qa/`.
- **P**: `dashboard/e2e/performance.spec.ts`, 75 timed UI actions; see the [README](../README.md).
- Service checks below refer to `backend/tests/test_coordination.py`:
  `test_review_flags_provenance_and_retained_confirmation` for evidence,
  `test_pair_decisions_flat_membership_and_concurrent_reversal` for pairs,
  `test_priority_policy_and_override_preserve_rank_and_delivery` for ranking,
  `test_due_boundary_overlapping_evaluators_and_restart` for deadlines and
  `test_link_and_split_preserve_outstanding_source_cycles` plus
  `test_split_restores_ambiguous_shared_followup_and_attributes_escalation`
  for reversal. `test_coordination_migration.py` compares legacy rows before
  and after two upgrade/downgrade cycles.

## Scenario checks

The rows follow specification order. A reference names the check to inspect;
run outcomes and limitations are recorded separately.

| Information verification | Evidence |
|---|---|
| Inspect a report | B: keyboard opening and paired evidence; S: original and current source |
| Access expires or changes | B: server logout during comparison; U: missing side and forced expiry |
| Age reaches the configured interval | Service clock and stale-boundary tests |
| Observations disagree | U: values and both source references; service consistency tests |
| Confirm or correct | D: confirmed and explicitly empty corrected set; B: preserved source |
| Uncertainty persists | B: clarification before confirmation, deferred review; U: prior decision |
| Concurrent or repeated action | B: transport drops a committed response, revalidation and exact replay |
| Conflicting decisions | B: intervening decision and fresh action ID; U: 409 comparison |

| Case associations | Evidence |
|---|---|
| Similar descriptions in different households | B: visible case comparison and reasoned anchor choice; service pair tests |
| Repeated transmission | S: original message replay and unchanged report identity |
| Associate and inspect | D: exact member search and distinct counts; B: linked reports and details |
| Reverse a link | D: verified needs and decisions survive reversal; B: restored member |
| Unsafe or competing link | Service scope, provenance and concurrent write tests |

| Priority and alerts | Evidence |
|---|---|
| Missing or invalid policy | B: initial policy setup; U: authoritative preview; service validation |
| Policy changes | B: change interval and check override expiry |
| Delayed delivery and ties | Service ordering tests; D: earliest group time |
| Unconfirmed or inconsistent inputs | D: future receipt excluded from ranking and periods; legacy revision two visible without an original; I: missing original explicitly labelled |
| Unreliable device clock | Service clock tests; S: receipt independent of reported creation |
| Relevant evidence changes | D: reassessment after grouping; B: policy invalidation |
| Deadline boundary and recovery | Service sweep and restart tests |
| Same unresolved condition | Service overlap, membership and policy tests |
| Acknowledge, escalate and follow up | B: same alert before and after acknowledgement, next deadline after follow-up |
| Acknowledgement is not resolution | B: preserved alert, delivery, assignment and rescue |
| Lower-urgency wait exceeds escalation threshold | Service restart: routine rank 2 ahead of high rank 1; P: escalated entry first; B: unchanged urgency |
| Repeated acknowledgements | Service acknowledgement and repeat-sweep tests |
| Override or withdraw | B: calculated and effective ranks, withdrawal and expiry; W2: overlapping moves |
| Disconnected or conflicting edit | U: uncertain command, malformed success and 409; B: exact retry; W4: competing moves, policy replay and changed alerts |

| Incident workspace | Evidence |
|---|---|
| Inspecting newly received cases | S: UTC midnight bounds, paging and drill-down |
| Operational states lack evidence | S and I: unavailable counts and separate status labels |
| A report is corrected | S: revision, retained receipt, recovery and private conflict history |
| Inspect initial review and overdue work | D: group predicates; B: overdue drill-down; I: changed snapshot |
| Inspect and return | I: filters, changed membership and selected row; B: decision history |
| Restricted entry | I: denied canonical and alias routes; S: cross-scope denial; W3: individual grants |
| Desktop and mobile comparison | B and L: labelled pairs, focus, themes and overflow; W5: narrow confirmation dialogs |
| Failed or delayed response | U: superseded searches and preserved receipts; S: failed detail refresh |

## Visual and accessibility checks

Chromium captured both workspaces at 320, 360, 390, 768, 1024, 1280 and
1920 CSS pixels in light and dark mode with reduced motion. The 28 views
passed horizontal overflow and visible control label checks. The comparison
keeps field names with their values on narrow screens. At 320 px the shell
wraps sign-out onto a second line. Keyboard checks covered opening a case,
cancelling a decision, restoring focus and changing theme. Halving the CSS
viewport and doubling device scale simulated 200% zoom without page overflow.

At 1280 px, sampled muted text and status labels reached at least 4.55:1 in
light mode and 8.36:1 in dark mode. Minimum input/select border ratios were
4.76:1 and 4.43:1 respectively. These are computed colour samples and
accessible label checks; no physical mobile device or screen reader was used.
Set `REACH_E2E_SOS_SCREENSHOTS=1` for the browser run to regenerate
`comparison-{width}-{theme}.png` and `priority-{width}-{theme}.png`.

## Independent review and regression coverage

| Finding | Change and regression evidence |
|---|---|
| Shared follow-up could silently discharge earlier obligations | A split restores the earliest unresolved cycle for each source. `test_repeated_group_followups_restore_oldest_unresolved_cycle` exercises both detach orders after two shared follow-ups. |
| Escalation could be assigned to the displayed alert instead of the triggering case | Each source records its own threshold crossing. The staggered split test checks the source ID, status and restored alert references. |
| Newer alert state could attach to an earlier cycle | The restored snapshot includes that cycle’s acknowledgement, escalation and detection times. `test_restore_future_source_cycle_does_not_inherit_newer_group_alert` covers a pending deadline. Later actions remain in history. |
| Incomplete overdue evaluation looked like zero matches | D checks the `409` response; I checks the unavailable message and retry. |
| A session could expire during a lock wait | `test_session_expiry_while_waiting_for_locks_and_before_commit` holds locks during intake, correction, review and replay and checks rollback on expiry. |
| Different households could share a label | B exposes both household IDs, with a warning on mismatch. The IDs come from scoped detail, outside the directory summary. |
| Policy writes could bypass preview | D rejects missing and changed previews, accepts the reviewed command and replays its receipt. B confirms the resulting policy version on the queue. |

## Limits

Clarification records a local question. Delivery to Android, durable offline
work and model suggestions are deferred. Linked households retain separate
evidence; aggregate demand, dispatch readiness and resolution cannot be
inferred. No external notifications, production traffic or live rescue data
were used. Search and notifications across the shell remain separate roadmap
work. Local performance evidence does not establish remote response times.

## Reproduce the checks

With Docker available, run each command from `backend` in PowerShell.
The harness creates a disposable PostgreSQL database and uses loopback for
the API and Chromium. Run the benchmark by itself to avoid competing with
other test processes.

```powershell
.\.venv\Scripts\python.exe tests/run_postgres.py .venv/Scripts/python.exe -m pytest -q
.\.venv\Scripts\python.exe tests/run_postgres.py .venv/Scripts/python.exe -m pytest -qs tests/test_coordination_profile.py
$env:REACH_E2E_SOS_SCREENSHOTS='1'
.\.venv\Scripts\python.exe tests/run_postgres.py .venv/Scripts/python.exe -m tests.run_browser
Remove-Item Env:REACH_E2E_SOS_SCREENSHOTS
.\.venv\Scripts\python.exe tests/run_postgres.py .venv/Scripts/python.exe -m tests.run_browser --performance
```

From `dashboard`, run `npm.cmd test`, `npm.cmd run lint`, `npm.cmd run typecheck`,
`.\node_modules\.bin\tsc.cmd -p tsconfig.app.json --noEmit` and `npm.cmd run build`.
From the repository root, run `openspec.cmd validate --all --strict`.
