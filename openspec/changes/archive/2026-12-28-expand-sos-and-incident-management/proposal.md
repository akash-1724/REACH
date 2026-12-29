# Proposal

## Why

The current directory exposes a limited case summary and the synthetic form accepts a small subset of reported information. Coordinators need to review structured reports, find cases within their scope, and inspect the evidence behind each status without confusing a receipt with rescue action.

## What Changes

- Close C1, W1–W5 and S1–S4 in this change: invalidate denied records, separate receipts from refresh, retain minimal authorised conflict evidence, improve navigation and responsive presentation, and measure the SRS dashboard workload on disposable data.

- Deliver Phase 2 of `reach-ui-expansion` on `/coordinator/incidents`, `/coordinator/incidents/synthetic` and `/coordinator/incidents/:id`, preserving `/dashboard` bookmarks.
- Expand the existing guarded synthetic flow with a sectioned Add Incident form, explicit review, stable retry and reasoned corrections to eligible synthetic reports. Keep ordinary v1 submissions compatible and existing authorisation intact.
- Extend the scoped FastAPI directory with server-side search, filters, ordering, totals and receipt age. Show supported summaries and link to their matching results.
- Provide responsive detail tabs for source and current data, reported household information, needs and history. Separate the five status dimensions. Gate dependent workflows on their own backend contracts.
- Cover the dashboard portions of REACH-REQ-01–10 and 16–20. Leave mobile delivery, public reporting, verification decisions, priority policy, allocation, shelter actions and resolution transitions to separate changes.

## Capabilities

### New Capabilities

- `coordinator-incident-workspace`: Scoped incident discovery, reviewed coordinator intake, correction, evidence inspection and recovery across the live dashboard and its service projections.

### Modified Capabilities

None published. Preserve the pending `sos-intake`, `incident-case-management` and `coordination-dashboard` deltas; this change adds coordinator workflows without replacing their invariants.

## Impact

Extends `dashboard/src/reach/`, `backend/reach_api/` and their test suites. Use an additive Alembic migration for new revision metadata if needed. Retain FastAPI, PostgreSQL and the existing Vite stack. Development remains loopback-only with synthetic data. No reference repository URL is available; the supplied brief and live REACH routes define the target.
