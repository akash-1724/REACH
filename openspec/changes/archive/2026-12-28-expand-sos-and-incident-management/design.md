# Design

## Context

`backend/reach_api/http/incidents.py` selects scoped cases and current revisions, searches IDs and filters by category and combined status. `http/sos.py` binds actor and scope, checks replay before version progression and stores revision, needs, receipt and history together. `sos_schema.py` forbids extra v1 fields. `dashboard/src/reach/live-incidents.tsx` has working directory, detail and synthetic submission paths. The directory currently owns local controls. `dashboard-shell.tsx` can crowd narrow breadcrumbs, and the existing draft hook only intercepts links, history and unload.

## Goals / Non-Goals

**Goals:** Extend the existing flow in place with explicit evidence, permission checks, accessible review, resilient retry and traceable corrections. Cover the browser portions of REQ-01–10 and 16–20.

**Non-Goals:** No new production intake authority, offline queue, public submission, Android client, model, verification or duplicate decisions, priority algorithm, assignment, map installation, shelter or resolution writes. Never treat synthetic success as a real emergency response.

## Decisions

### Phase 2 corrective verification

On lost record access (including concealed 404 or revoked correction eligibility), discard the parent snapshot, draft, selection and private directory state. Allow detail again only after a new authorised read. Keep a validated receipt mounted while a separate refresh is pending or temporarily fails; retry only the read. Never retain protected content across denial.

Persist a bounded conflict projection attached to the existing immutable conflict event via an additive migration. Retain attempted message identity, expected version and structured assistance evidence (people count and categories) alongside existing actor, time, reason and versions. Exclude rejected free text, identity claims, contacts and precise location. Only the original submitting coordinator with current record access and correction eligibility may see this projection in History. Do not infer missing legacy values or change accepted data.

Use available content width for filter breakpoints, one unavailable-count notice, a sticky desktop identifier with a scroll hint, stacked phone results and a keyboard-accessible Light/Dark/System account menu. Keep safety notices and synthetic labels. Measure filter and status interactions through rendered results with five independent authorised sessions and 100 current unresolved synthetic incidents in a disposable scope. Require every measured sample within two seconds and record environment and limits.

### Preserve the existing writer and v1 contract

Use the existing `POST /api/v1/sos/synthetic/messages` with a strict version discriminator. Retain `SOSMessageV1` and existing normalisation and receipt semantics exactly, including the ordinary endpoint. Introduce v2 only on the synthetic path; avoid relaxing v1 or building a parallel writer that could diverge on concurrency. Validate a strict integer version before dispatch and update safe validation error paths. Include all v2 content in replay comparison. Forbid body-supplied scope, authenticated actor, verification and operational state. Require the current session, origin, grants, enabled flag and existing source ownership/scope checks on every attempt including replay. Return separate server eligibility for creation and for correcting a particular report.

Retain the v1 base bounds: nonblank description up to 4000 characters, 1–1000 people, unique medical_assistance/evacuation/other selections, finite in-range confirmed coordinates, offset-bearing event time and UUID identities. Require emergency type, reported source and reporter type with explicit unknown choices. Require relationship or explicit unknown for assisted reports. Additional reporter name, contact, household label, hazards, address, locality, landmark, nonnegative accuracy in metres and further support notes are optional. Represent each household requirement as reported yes/no/unknown; missing legacy information stays unknown. Keep reporter claims separate from the authenticated actor and service channel. No form autofill from fixtures or current geolocation.

Add nullable revision-scoped structured metadata via Alembic after `0003_sos_cases`, reusing existing columns and need snapshots for common fields. Store v2 correction reasons in the corresponding `CaseEvent.reason` (trimmed, 1–100 characters). Keep original and current metadata attached to their revisions; do not infer past values. Reuse transaction boundaries and existing conflict records. Preserve legacy v1 correction behaviour. A v2 correction is a complete reviewed revision with the same report ID, new message ID, next report version and expected case version. Never overwrite a newer revision.

### Scope queries before aggregation

Extend `GET /api/v1/incidents` and `GET /api/v1/incidents/{id}` additively. Preserve `search`, `category`, combined `status`, `page`, `page_size` and default latest receipt descending with case ID tie-breaker. Add separate delivery, team acceptance and rescue filters, UTC first-receipt bounds `[from,to)`, and allowlisted sort keys for first receipt, latest receipt, people and case ID with stable ties. Reject invalid bounds, sort or page inputs. Keep the existing 100-row cap. Count distinct cases before pagination; avoid multiplying cases by joined needs.

Use a body-based read-only `POST /api/v1/incidents/search` for free text and location alongside the same controls, sharing the scoped query with GET. Require same-origin access, no-store responses and no logging of search bodies. Match case/report IDs and permitted current location labels, locality, address or landmark as literal text. No contact search until a separate field permission exists. Return only permitted location summary, reported type, people, statuses, first receipt, latest receipt, service observation time and safe identifiers for rows. Keep contact and detailed household fields out of list and count responses.

Derive first receipt from the original accepted revision. Compute elapsed time from that instant to the server observation time; label it “Time since first receipt” to avoid claiming an operational SLA. Display localised timestamps with explicit zone. Use UTC calendar dates for the selected period and today by default for Newly received only. Leave the directory unrestricted by date until a range or card is selected. Compute `total` and `newly_received` against the same scoped filters and consistent snapshot. Future awaiting verification, active and resolved metrics are nullable, with no invented predicates. A failed request is distinct from an empty result.

### Keep dependent features behind working contracts

Use the existing grant map and aliases. Show Overview, Household, Assistance Needs and History as keyboard-accessible tabs. Preserve the original/current comparison, authorised reporter/source detail and event order with stable ties. Render explicit delivery, verification, assignment, rescue and case labels. Map received, not_assigned and not_started to Received, Unassigned and Pending respectively. Use Unknown for absent verification or case evidence; never derive Open or Resolved from receipt. Keep pending local sends distinct from service records.

Phase 3 owns Verification, comparison, urgency, priority filters and related counts. Phase 6 owns MapLibre selection and map links. Phase 7 owns Rescue Plan, Assignments, team filtering, validation of completion and explicit resolution/reopening. Phase 8 owns Shelter. Phase 10 supplies suggestions. Add each tab, filter, link or action only with its authorised service; avoid placeholder panels.

### Design a light incident workspace

Use the relevant installed UI skills: `no-ai-design-slop` to review hierarchy and density, `tailwindcss` for responsive theme tokens and `beautiful-shadows` for floating surfaces where needed. Use `browser` and `workflow-progress-screenshots` for visual checks. Record the skills used with the results.

Keep the navy sidebar and primary action. Use a light slate canvas (`#F8FAFC`), white panels, dark slate text (`#0F172A`), soft dividers (`#E2E8F0`) and pale blue selection (`#EFF6FF`) with a visible marker. Give the directory one clear heading and action row, compact summaries, a grouped filter bar and a readable table. Use restrained elevation for menus and dialogs. Separate intake sections with spacing and headings; keep the synthetic warning and receipt state prominent. Use dark text on pale semantic badges with explicit labels. Preserve the Phase 1 Inter scale, dark mode and reduced motion.

### Keep queries and edits scoped to the session

Use the shared shell, shadcn/ui controls, existing theme, Lucide and installed form/validation and table tools. Adapt TanStack Query or the current abortable request pattern to cancel obsolete reads, avoid automatic write retries and clear protected data on identity changes. Keep non-sensitive filters in validated URL parameters; hold free text, location, selection and drafts in session-bound memory. Restore controls through every return path including shell links. Invalidate directory summaries and detail after confirmed changes. Use local table scrolling and a separate narrow breadcrumb row; preserve the desktop dimensions.

Extend the shared draft guard to cover voluntary sign-out from both shell controls and account forms. Use one confirmation per departure, native unload protection, and no prompt on forced expiry. Freeze the reviewed envelope on submission. For timeout, malformed receipt or uncertain outcome allow exact retry, never a silent reissue with another ID. Check receipt identity, versions, case and service timestamp before success. After definitive validation failure retain input and review edits anew. On 409 show the server conflict, retain draft for comparison and require fresh versions and explicit review. Discard only on confirmation or forced access loss. This phase makes no recovery promise after a browser restart.

## Risks / Trade-offs

- Silent incompatibility with stored v1 envelopes → verify replay across upgrade and service restart with existing receipts.
- Sensitive fields leaking beyond scope → authorise before querying, minimise projections, clear cached data and test unrelated scopes, denied actors and redacted errors.
- Duplicate submissions and competing edits → test concurrent calls, rollback, stale versions and discarded responses using disposable PostgreSQL.
- Earlier dashboard verification gaps → cover mobile controls, voluntary sign-out and rendered state text explicitly, including regressions for account drafts.

## Migration Plan

Exercise upgrade with existing v1 rows on a disposable copy. Apply the additive migration, deploy the compatible loopback API, then enable the updated dashboard. Keep synthetic intake disabled by default. Roll back the UI first and disable writes if needed; keep the compatible service and metadata while v2 records exist. Test destructive downgrades only on disposable copies. Record commands and limitations in the README.
