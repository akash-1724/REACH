# Phase 3 coordinator service

The request and response contract is in [phase3-api.md](phase3-api.md).
The service uses FastAPI with PostgreSQL. Verification decisions, associations,
priority decisions and follow-ups never edit source ownership, SOS receipts,
delivery status, team acceptance or rescue progress.

## Access, transactions and retries

| Operation | Current grant, in addition to `incident:read` |
| --- | --- |
| Scope list, verification search and evidence, priority and alert search | None |
| Confirm, correct, defer, clarify | `incident:verify` |
| Candidate, keep separate, link, unlink | `incident:associate` |
| Policy preview and save | `incident:priority-policy` |
| Set urgency, override, withdraw | `incident:priority-change` |
| Acknowledge, escalate, follow up | `incident:alert-manage` |

These grants belong to disaster coordinators. Every Phase 3 request checks the
live session and account. Search and mutations are limited to current
coordinator scope; both sides of a pair must belong to that scope and have
the same synthetic provenance. A missing session gets `401`, a missing grant
gets `403`, and a missing or out-of-scope record gets the same `404`. Successful
and failed responses use `Cache-Control: no-store`. Private searches and
decisions use POST bodies. HTTP logs contain only status, timing and request ID.

Search returns an opaque scope version. Authorization is checked before
replay or version comparison. A write takes the scope lock and locks affected
cases in stable ID order; accepted intake uses the same scope lock before
creating or updating a case. Requests recheck session expiry after waiting
for locks and before returning a receipt or committing. The receipt and projection commit in one
transaction. A failed commit does not consume the action ID. Retrying the
same action with the same ID, actor and normalized body returns the original
event, including its timestamp, even if the scope version has since advanced.
Altered reuse and stale writes return `409`. Validation failures return `422`.
After a conflict, refresh authority and evidence before issuing a newly
confirmed command with a new ID. An uncertain outcome can be retried with
the identical body.

## Verification and shared cases

Verification search lists all original case identities; priority normally
lists shared anchors once. `case_id` can select an individual linked source.
Text search matches IDs, descriptions and location labels; in priority, a
matching member locates the group. Pagination is applied after filtering.
`members` contains all source cases in the current group, including the
anchor. `created_at` and `first_received_at` on a review row refer to the
original source, while `waiting_since` uses the group's earliest valid first
service receipt. For original/current payloads, timestamps and ownership,
use incident detail. `snapshot(db, scope_id, now)` is the same projection
without paging and includes `scope_id` on each item; the caller applies
authorization and selects its transaction observation time.

`verified_needs: null` means no known confirmation. `[]` is an explicitly
confirmed empty set. Defer and clarify retain earlier confirmed needs;
clarification records a local question and claims no external delivery.
New revisions and changed comparison evidence can require reassessment.
Pending review includes initial, deferred and clarification work; it can
overlap reassessment for a source that has never been confirmed.

Checks compare differing explicit yes/no observations and counts for the
same household; different household identifiers are reported separately.
The comparison never treats an unknown observation as a contradiction.
Staleness is inclusive at `event time + stale_minutes`. Missing policy,
absent/unusable device timestamps, a device timestamp after receipt and the
Unix epoch or earlier are distinguished from an evaluated fresh observation.
The source dates remain available for inspection; no device timestamp affects
rank, waiting or deadlines.

`POST /verification/evidence` accepts `scope_id` and `case_id` in the same
request shape as verification search and returns `{items,version}`. Each
finding identifies its rule and version, observation time, source revision,
compared values, and the other source when applicable. A verification
decision records the exact findings it considered. The findings do not
verify a need, establish identity or assign urgency automatically.

Candidate identity is an unordered pair. Keep-separate closes the candidate;
a new source revision permits renewing a previously rejected pair. Link
names the anchor and one standalone member; many members can join an anchor
without nesting groups or joining two existing groups in one command. Record
the supporting common-incident evidence in `reason`, especially when
households differ. Unlink names the existing anchor and member and records
the link it reverses. Both transitions preserve source observations, decisions
and receipts. A group has one priority entry and one active overdue alert;
the service does not sum source people or needs into a resource demand.
Changing membership invalidates shared urgency, preserves outstanding dates,
retires affected moves and flags reassessment. A detached source can recover
its own prior urgency and cycle. On reversal, a group follow-up that cannot
establish coverage of its individual members restores the potentially
outstanding source deadlines and flags reassessment. The review history retains
both the shared follow-up and the exact cycles restored on the split. When
successive shared follow-ups overlap, a source keeps its earliest unresolved
cycle regardless of split order. Restoration brings back that cycle's own
alert, acknowledgement and escalation state; newer activity remains in history.

## Policy, ordering and follow-up

All policy intervals are positive integer minutes. Policy has no default
levels or thresholds. Highest urgency is first in `levels`; equal urgency is
ordered by earliest first service receipt, then case ID. Rank is scope-wide
and independent of filters, pages, device clocks and override positions.
Cases without a valid service receipt, confirmed urgency or applicable policy
remain accessible without an inferred rank. Reassign decisions before
removing an active level; standalone urgency retained on a linked source must
also be reassigned before removing its level. Preview does not change the
policy or queue. A save checks the exact previewed command, actor, current
version and impact; if the impact has changed, preview it again before saving.

An override is a move to an existing rank, with the underlying rank retained.
For example, with test-only ranks A=1, B=2, C=3, moving C to position 1 yields
C, A, B. A later move of B to position 1 yields B, C, A. A new move for the
same case supersedes its previous move. Withdrawal, policy or applicable
ordering changes retire the move and preserve its history. Escalated work
appears first in the default priority view without changing base/effective
rank or making claims about operational readiness.

The first deadline uses the first service receipt plus the configured
interval. Follow-up schedules from the recorded action time. Policy and
urgency changes recalculate deadlines without clearing existing overdue
conditions. Acknowledgement and escalation retain the active warning. Only
a recorded follow-up closes it and starts the next cycle; total waiting does
not restart. Detection and due times are distinct. The PostgreSQL uniqueness
constraint permits one active alert per scope and group; linking consolidates
the visible warning while preserving independently outstanding source
conditions for a later split. Each automatic escalation records the source
cycle whose threshold was reached, even when a different source holds the
visible group alert. A split therefore restores only the escalation that
applies to each original source.

The evaluator runs at API startup and every `REACH_FOLLOWUP_SWEEP_SECONDS`
seconds (default 15). This cadence is independent of the follow-up and
escalation policy. It catches up after downtime without a dashboard, and
updates `last_sweep` only after successful scoped evaluation. Overlapping
instances skip a busy scope and retry on their next tick. A due condition
becomes detectable at `now >= due_at`; escalation uses its configured
positive interval. Compare `last_sweep` with `observed_at` to assess stale
evaluation. Set the cadence to `0` to disable the worker for disposable tests
or a controlled rollback.

## Migration and recovery

Run `alembic upgrade head` before starting the updated API.
`0006_coordinator_review` (from `0005_sos_conflict_evidence`) adds scope state, source decision pointers,
unordered pairs, flat memberships, priority projections, follow-up cycles,
and append-only events that also serve as receipts. `0007_policy_preview`
stores the fingerprint of the previewed command and impact. No source records are
rewritten. Existing verified evidence is read from its original revision;
if it predates the current revision the source requires reassessment.
Upgrade does not invent any policy, urgency, alert or verified decision.

For operational rollback, disable the evaluator and coordinate withdrawal of
Phase 3 write access at the service boundary. Retain the additive tables
and audit history. Destructive downgrade is intended only for disposable
copies: it removes the Phase 3 decisions, policies, alerts and action receipts
but preserves legacy v1/v2 intake receipts, revisions, verified snapshots and
owner-only rejected correction evidence.
