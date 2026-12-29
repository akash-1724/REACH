# Design

## Context

See `proposal.md` and the active `reach-ui-expansion` roadmap, pages 04, 13 and 06. SRS v1.1 §§4.3, 4.5, 4.14, 5.1–5.4 and the appendix on operational intervals leave policy values to configuration. SDD §§1.4, 1.6, 1.15 and figures 4.1–4.2 separate human review from source intake and downstream operations.

`SourceReport.incident_id` anchors immutable revisions and v1/v2 receipts. `http/incidents.py` currently reads verified snapshots against the current revision. `http/sos.py` checks ownership, scope and expected case version. `identity/permissions.py` currently gives coordinators incident read and synthetic intake. The live React entry uses `dashboard-routes.ts`, the incident read hook and in-memory selection. Extend these paths and exclude disconnected previews.

## Goals / Non-Goals

**Goals:** Explain each decision from the evidence and policy used at the time. Keep report-level corrections independent of operational review. Make scope, freshness, unresolved work and time basis visible.

**Non-Goals:** Keep development synthetic and loopback-only. No public reporting, model inference, similarity scores, forecasting, simulation, Android outbox, advanced security work or external dispatch. Leave global search/bell and admin settings to separate changes. Phase 4 consumes scoped measures, Phases 5–9 supply downstream constraints and lifecycle events, Phase 10 may supply candidates and Phase 12 owns device delivery and further hardening.

## Decisions

### 1. Authorise and commit each action

Extend existing FastAPI dependencies with explicit coordinator grants for review, linking, priority changes, policy management and alert actions alongside `incident:read`. Synthetic submission permission remains independent. Filter every query by authorised scope before aggregation, comparison, ordering or paging. Select one authorised scope for policies and ranks. Reject mixed scopes and mixed synthetic provenance. Recheck session, account, grants and all affected records inside each transaction. Preserve concealed 404, expired 401 and forbidden 403 handling.

Expose scoped review and candidate searches under `/api/v1/verification`, queue and policy under `/api/v1/priority`, and follow-up reads/actions under `/api/v1/alerts`. Use POST bodies for private searches, no-store responses and redacted errors. Keep private text out of URLs, logs and persistent browser storage. Return observation time, current versions and action eligibility with reads.

Use an action ID, actor, target, reason, expected case/source/group and applicable policy/queue versions. Lock the scope ordering record before affected cases in stable ID order for queue changes; coordinate intake invalidation under the same order. Check authorised exact replay before optimistic version comparison. Reject changed reuse and stale versions with 409, invalid input with 422. Commit append-only event, current projection, applicable version increments and action receipt together. Never rewrite original intake receipts. A new source revision invalidates stale reviews even if an old screen still displays them. Serialise competing review decisions per report/revision and verify expected decision, source and group versions under lock; the loser sees the winning decision and must compare before trying a fresh action ID.

Keep draft/uncertain actions in session memory only. On reconnect fetch current authority and evidence, retry the identical uncertain command or compare changed inputs and renew confirmation. No automatic offline write. Distinguish a committed receipt from a failed subsequent read, including malformed successful responses. Clear on denial, expiry or identity change; prompt before voluntary draft loss. Durable disconnected operation belongs to Phase 12.

### 2. Review sources independently

Store append-only decisions referencing report and revision IDs, reviewed evidence, previous decision, structured verified needs, reason, actor and UTC time. Maintain separate latest review and latest confirmed pointers per report. Replacing source categories would lose provenance. An explicit empty confirmed set differs from no decision. Defer and clarification record outstanding questions locally, with no assertion that a message was delivered. A newer report reopens review beside its prior decision. Include initial, deferred and clarification work in pending; distinguish reassessment. Lists can overlap.

Compare explicit yes/no medical, mobility, evacuation, transport and shelter observations for the same subject, current vs confirmed values and comparable counts and household identifiers. Distinguish different households sharing an incident. Flag conflicting identity for inspection without assuming equivalence. Ignore unknowns, preserve both sides and show rule/version and source times. A flag disposition references exact evidence; changed evidence requires another review. Evaluate staleness from each source's latest event time in UTC using the scoped interval; mark missing or implausible clocks unevaluable. Show delayed delivery separately. A stale flag never invalidates a confirmation automatically.

### 3. Associate without rewriting source ownership

Use a versioned membership table over stable incident IDs, plus immutable candidate and association events. An unlinked case represents itself. Manual selection compares two eligible cases by ID, time, location, full permitted text and household evidence. Store one open candidate per unordered pair. Preserve a reasoned keep-separate decision; new evidence permits renewed review. A source report counts once across relay copies and revisions; different source IDs remain individually inspectable. Group identity, distinct-case metrics, queue membership and demand projections use the anchor once. Maintain household-specific demand evidence separately: do not sum possibly duplicate people or needs as an operational resource request before a coordinator verifies an aggregate; show demand as unconfirmed instead of fabricating a total.

Use a flat group with an explicitly selected anchor and one active membership per case. Permit a standalone member to join an anchor; reject cycles, implicit group merges and stale membership. Preview all affected identities and require explicit common-incident evidence when households differ. Reversal references the original event, detaches that member and preserves later source-specific decisions. Retain group-only decisions in history for reassessment. Original ID lookups and corrections still target original cases. Unlike physical reassignment this keeps prior receipts replayable.

On membership change require renewed shared urgency, retire affected overrides and preserve prior deadlines and overdue warnings as outstanding review work. Keep original due times visible until reviewed; consolidate overlapping warnings once per group. On reversal restore source-specific outstanding cycles and flag ambiguous group follow-ups. Linking cannot silently discharge overdue work.

### 4. Reproduce priority and follow-up

Proposed ordering for review: configure an ordered list of named urgency levels, positive follow-up and overdue-escalation intervals per level and a positive stale interval. Authoritative waiting starts at first service receipt, not a device clock. Store versioned policies with units, actor, time, reason and impact preview. Reject missing fields, invalid durations and removal of active levels without migration. No clinical cut-offs or default urgency. Allow review without policy; display unavailable calculations. Retain the exact policy used by each decision.

At one server UTC instant, take the earliest first service receipt among current group members. Flag missing or future service receipt and absent, future, after-receipt or implausibly early device creation times; show reported creation separately as untrusted and label any delivery-delay estimate. Never use an unreliable device time for rank, wait or deadline. Compute wait = observation time minus first receipt. Order by confirmed urgency first, wait descending, then stable anchor ID. Rank across the whole scope before filtering. Never infer urgency from category or a consistency flag. Re-evaluate on relevant changes; preserve confirmed urgency alongside pending review. Unknown inputs remain in a separate visible review list.

For an override, preview a move to a valid position in the current ranked list and require reason and confirmation. Retain calculated rank. Apply recorded moves in service sequence to that list, one active move per case. End on withdrawal, supersession or a change to ranked membership, policy or confirmed ordering inputs; record invalidation and show the recalculated order. Reject stale queue versions. An intervention cannot approve a plan or change allocation. Consume only authoritative blocker reasons; capability, capacity, availability and predecessor checks remain mandatory when their services arrive.

First deadline = first service receipt + level interval. Later deadlines use the last recorded follow-up + applicable interval. Recompute outstanding deadlines on policy/urgency changes with history; show reassessment if a previously overdue condition changes. Never clear an existing alert by editing its threshold alone. Run an idempotent server-side due sweep independent of UI reads, with startup catch-up and a configurable cadence. Index open deadlines and enforce uniqueness by scope, group and unresolved follow-up condition (not just a transient deadline or association ID); on grouping and reversal, reconcile active condition identity before insertion. Process due rows under locks at `now >= due_at`; retain due and detection times separately. Surface delayed evaluation and last successful sweep. Acknowledgement retains overdue state and does not resolve the incident. A reasoned follow-up closes that condition and starts the next cycle. Future authoritative resolution can stop scheduling.

At a configured positive escalation interval after a deadline, move the still-unresolved condition into a separate human review lane before unreviewed routine work, regardless of confirmed urgency. Keep base urgency and calculated rank unchanged; expose overdue age, trigger and review disposition. Acknowledging repeatedly does not dismiss or restart escalation. Only a documented follow-up or later authorised resolution clears the review obligation. This prevents indefinite starvation without silently changing the clinical urgency, claiming dispatch or weakening Phase 7 allocation gates.

### 5. Integrate pages and measures

Keep individual directory records and Newly received semantics intact. Add group identity, review state, urgency, rank and overdue fields. Count distinct groups with at least one member never confirmed/corrected for Awaiting verification; count groups with outstanding overdue cycles for Overdue. Derive drill-downs from the identical scoped predicates and snapshot, returning a refresh notice if the snapshot changed. Provide separate reassessment filters. Distinguish confirmed zero from failure or incomplete configuration. Keep active rescue, resolved and assigned-team controls gated by future contracts.

Reuse the authenticated shell and account appearance menu. Add permission-aware routes and breadcrumbs, retain Phase 2 aliases and return context. Verification shows a queue, source comparison and labelled action form. Alerts shows order, evidence, deadlines and blockers, with scoped policy editing and confirmed interventions. Preserve text and focus on validation failure, restore focus on dialog close, announce asynchronous outcomes and protect voluntary navigation. No decorative metrics, development labels, dead controls or mock service responses in live views.

Use `no-ai-design-slop`, `tailwindcss` and `beautiful-shadows` for layout review, container widths and restrained menu/dialog elevation. Reuse Inter, navy sidebar `#07111F`, slate `#F8FAFC`, white surfaces, pale blue selection `#EFF6FF`, semantic text badges, shared shadcn/ui controls and dark tokens. Place evidence side by side where it fits and stack corresponding labelled fields on phones. Keep keyboard selection distinct from status; respect reduced motion. Use `browser` and `workflow-progress-screenshots` during implementation for real before/after, keyboard, error and recovery evidence. Require 4.5:1 normal text and 3:1 essential boundaries/focus in both themes.

## Risks / Trade-offs

- Scope-wide ordering contention → measure concurrent filters and status reads; index scope, membership, active decisions and deadlines. Keep the timer outside browser sessions.
- Incorrect association or stale review → require a preview, actor and reason, current evidence, atomic reversal and independent report history.
- Late service restart or unavailable policy → show evaluation freshness, reconcile missed deadlines and never assert a guaranteed response time.
- Sensitive comparisons → minimise list fields, authorise both sides and preserve owner-only rejected correction evidence.

## Migration Plan

1. Add Alembic revisions after `0005_sos_conflict_evidence` for policies, decisions, associations, queue versions, overrides, follow-up cycles, alerts and action history. Preserve source and event tables. Derive standalone identities from existing cases and preserve any existing verified evidence with provenance. Do not invent confirmations, urgency or deadlines.
2. Test migration, restart and rollback on disposable PostgreSQL. Release additive API projections and the evaluator before enabling routes. Verify existing synthetic creation, owner correction, receipt replay and Phase 2 timings.
3. For rollback disable new writes and the evaluator, withdraw new navigation and keep compatible reads and audit data intact. Restrict destructive downgrades to disposable copies.
