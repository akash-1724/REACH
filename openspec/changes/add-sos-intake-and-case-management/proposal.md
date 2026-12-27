# Proposal

## Why

The authenticated REACH dashboard does not yet have authoritative incident data; the existing incident workspace uses local preview state. Establish durable SOS intake now so the PC dashboard and a future Android client share one contract for delivery, provenance and case history.

## What Changes

- Add a versioned FastAPI intake contract and durable PostgreSQL records for households, immutable source report revisions, messages, incidents, reported and confirmed needs, receipts and event history.
- Use stable report, message and case identifiers, preserve source creation and server receipt times separately, and acknowledge only committed message versions. Deduplicate retries and detect stale or conflicting updates without changing current accepted information.
- Keep reporter-confirmed input distinct from coordinator-verified need. Keep delivery, team acceptance and rescue progress separate; do not expose rescue transitions or infer them from intake.
- Add an opt-in, authenticated synthetic SOS entry point on loopback. It uses the same API contract and storage as the future mobile client, not a parallel mock pipeline.
- Adapt the existing incident directory, detail and timeline components to permission-scoped server data. Add search, filters and empty/error states; no fake records or actions. Keep existing authentication and account management working.
- Define seams for verification, AI suggestions, duplicate review and allocation without implementing those workflows. Android, Nearby Connections, operational caregiver delegation, AI models and production security remain out of scope.

## Capabilities

### New Capabilities

- `sos-intake`: Structured SOS validation, durable source provenance, idempotent messages and authoritative receipts.
- `incident-case-management`: Scoped incident directory, case detail and status history with separate operational state axes.

### Modified Capabilities

None in the canonical spec tree. Extend the existing authorization mechanism with case-specific grants and record-scope checks; do not change account administration or session contracts.

## Impact

Touches FastAPI `/api/v1`, SQLAlchemy/Alembic, PostgreSQL and the authenticated React dashboard. Development remains loopback-only with synthetic data. `establish-android-foundation` stays paused at 0/6, and the four final-phase tasks in `establish-authentication-foundation` remain open. SRS §§4.1–4.5, 4.14 and 4.16 and SDD Modules 1–5, 14 and 16 govern this slice; the design identifies the requirement subsets covered and those still deferred.
