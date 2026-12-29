# Tasks

## 1. Scope, persistence and compatibility

- [x] 1.1 Extend coordinator grants and per-record checks. Document the action matrix and test every role, direct access, revoked sessions, mixed scopes and concealed IDs in FastAPI.
- [x] 1.2 Add migrations and indexes for the entities in design §Migration Plan. Verify upgrade, restart and disposable rollback with legacy v1/v2 receipts, revisions, verified evidence and private conflicts intact. Document rollout and recovery.
- [x] 1.3 Implement transactional action receipts, version checks and append-only history. Test exact retry, changed reuse, concurrent writers, rejected commands, failed commits and log redaction against disposable PostgreSQL. Document response and recovery contracts.

## 2. Evidence and verification

- [x] 2.1 Build scoped pending, stale, conflicting and duplicate queries with evidence projections. Verify pagination, filtering, source attribution, original/current times and scope isolation; document query semantics.
- [x] 2.2 Implement explainable consistency checks and dispositions. Test synthetic clock boundaries, missing configuration, unknown values, conflicting assistance statuses, mismatched counts and distinct households; verify no automated changes to truth or urgency.
- [x] 2.3 Implement confirmation, correction, defer and clarification actions. Document the decision states and verify empty versus unknown needs, reason validation, new revisions, simultaneous conflicting edits, stale source and group versions, unchanged source ownership and prior confirmation retention.

## 3. Manual duplicate review

- [x] 3.1 Add pair selection, comparison and keep-separate decisions. Test both pair orders, differing households, repeated transmissions, independent observations and review without models. Document evidence requirements.
- [x] 3.2 Add confirmed association, flat membership and reversal events. Test cycles, stale versions, mixed provenance, cross-scope denial, concurrent reversal, retries and preservation of original ID search, correction, receipts and later decisions.
- [x] 3.3 Document membership transitions and test that grouping and splitting trigger reassessment, preserve original identities and decisions, deduplicate incident totals, queue entries, alert conditions and resource demand, and never copy household-specific needs or silently discharge outstanding work.

## 4. Priority and overdue work

- [x] 4.1 Add scoped policy editing and impact previews. Test missing, invalid and concurrent changes, level migration, positive escalation intervals, history and permissions. Document time units and required configuration without operational defaults.
- [x] 4.2 Implement confirmed urgency and stable scope-wide ordering using first service receipt. Verify delayed delivery, unreliable device clocks, missing/future service times, equal ranks, filter-independent positions, changed verification and unknown inputs with deterministic tests.
- [x] 4.3 Implement reasoned moves, withdrawal and expiry. Test stale queue versions, competing changes, underlying versus effective rank, history and unchanged safety blockers. Document ordering examples using test-only data.
- [x] 4.4 Implement durable follow-up cycles, due evaluation, restart catch-up and freshness reporting. Test before/at/after deadlines, overlapping workers, downtime, policy changes, linking and reversal without duplicate alerts for one unresolved condition, with no dashboard open.
- [x] 4.5 Add acknowledgement, configurable starvation escalation to a coordinator review lane and recorded follow-up. Test repeated acknowledgement, retained overdue state, separate confirmed urgency, new deadlines, unchanged delivery/rescue/resolution and evaluator restart recovery. Document evaluator operation.

## 5. Dashboard integration

- [x] 5.1 Apply `no-ai-design-slop`, `tailwindcss` and `beautiful-shadows` to the existing shell. Capture Phase 2 baselines and verify grant-aware navigation, direct entry, breadcrumbs and theme persistence before enabling each complete route.
- [x] 5.2 Build the Information Verification queues, comparison and decision forms. Test keyboard review, mobile field pairing, inline errors, confirmation, cancellation, clarification, link previews and reversal through live synthetic browser journeys.
- [x] 5.3 Build Priority & Alerts with scoped policy forms, queue explanations, blockers, deadline states and accountable actions. Verify missing policy, recalculation, override expiry, acknowledgement, escalation and follow-up in Chromium.
- [x] 5.4 Extend incident query contracts, directory, detail and History. Test combined filters, distinct-group counts, matching drill-downs, changed snapshots and restored navigation. Verify receipt periods, legacy aliases and unsupported metrics remain accurate. Update the incident API guide.
- [x] 5.5 Reuse protected draft and request handling across new views. Test disconnect, exact retry, partial refresh, conflicts, stale searches, voluntary sign-out, browser Back, forced expiry and loss of one side of a comparison. Verify no private drafts leak into URLs or persistent storage.
- [x] 5.6 Use `browser` and `workflow-progress-screenshots` to inspect real loopback workflows in both themes at 320, 360, 390, 768, 1024, 1280 and 1920 CSS pixels. Record screenshots, keyboard focus, screen-reader labels, zoom, reduced motion, contrast and overflow results. Audit visible copy, provenance, destinations and controls.

## 6. Integrated acceptance

- [x] 6.1 Extend the existing five-session, 100-case benchmark to review, alerts, combined filters and detail. Verify every measured interaction renders correct results within two seconds. Record hardware, versions, network, sample timings and limits in README.
- [x] 6.2 Run the complete disposable PostgreSQL, dashboard, Chromium, lint, typecheck and production build checks. Verify migration compatibility, end-to-end decision history, separate operational states and zero fabricated records or metrics.
- [x] 6.3 Map each delta scenario to independent verification evidence and record gaps against the SRS, SDD and roadmap. Update the active roadmap and README with actual results. Run strict validation of this change, the roadmap and main specs before presenting the verification report.

## 7. Verification follow-up

- [x] 7.1 W1: Project and display the active alert's original deadline and detection time even when it originated on a linked member.
- [x] 7.2 W2: Audit effective positions before and after moves and withdrawals with overlapping overrides.
- [x] 7.3 W3: Gate individual workspace controls by grant while retaining server checks.
- [x] 7.4 W4: Exercise concurrent overrides, uncertain policy saves and changed alert cycles.
- [x] 7.5 W5: Test every coordinator confirmation at 320 and 390 CSS pixels in both themes with keyboard navigation.
- [x] 7.6 S1: Profile queries, make measured local improvements and document larger Phase 4 work. Repeat the benchmark and preserve prior overruns.
- [x] 7.7 Repeat regression suites, independent review and strict validation; update acceptance evidence and roadmap before archival review.
