# Proposal

## Why

Coordinators can inspect reports but cannot record which needs they verified, distinguish a repeated report from independent evidence, or tell which request needs follow-up first. Phase 3 adds those decisions to the existing incident workflow while retaining the evidence behind each one.

## What Changes

- Add Information Verification at `/coordinator/verification` (page 13). Compare original reports, current observations, unresolved discrepancies and confirmed needs. Confirm, correct, defer or request clarification with reasons.
- Compare possible duplicates manually. Record supporting evidence for keeping reports separate, associating them with a shared case or reversing an association. Preserve receipts, source identities and histories.
- Add Priority & Alerts at `/coordinator/alerts` (page 06). Calculate authoritative waiting from first service receipt while displaying reported creation time and delivery delay separately; never trust device timestamps for ranking. Explain confirmed urgency, queue order and blockers; configure overdue escalation and human review so lower-urgency work cannot silently starve. Keep escalation distinct from urgency, acknowledgement distinct from resolution, and record justified overrides.
- Extend page 04 with scoped verification and priority filters, authoritative counts, detail links and decision history. Preserve separate delivery, team acceptance, rescue and resolution states.
- Keep the light and dark dashboard, accessible mobile flows, loopback restriction and synthetic provenance. Defer AI ranking and classification, Android, advanced security, dispatch, global search, shell notifications and general settings to their roadmap owners.

## Capabilities

### New Capabilities

- `information-verification`: source comparison, consistency flags, human decisions and review history.
- `case-associations`: manual duplicate decisions and reversible grouping without losing report identity.
- `priority-and-alerts`: configurable queue rules, explained ordering, follow-up alerts and overrides.

### Modified Capabilities

- `coordinator-incident-workspace`: integrate review results, queue state, scoped metrics and navigation with the existing directory and detail views.

## Impact

Extend FastAPI permissions, PostgreSQL persistence and migrations, incident projections, React routes, shared components and tests. Preserve v1/v2 intake, exact replay and owner-only source correction. No external messaging, public reporting or new model dependency. This covers the manual portions of SRS v1.1 §4.3 (REQ-12–15), §§4.5 and 4.14 (REQ-21–25, 66–70) and SDD §§1.4, 1.6 and 1.15. REQ-11 and semantic ranking/evaluation remain in Phase 10.
