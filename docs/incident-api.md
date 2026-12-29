# Incident API

All endpoints use the existing browser session. Synthetic writes and incident
search require the configured `Origin`; incident reads require `incident:read`.
Protected responses use `Cache-Control: no-store`.

## SOS submission and receipts

| Endpoint | Request |
| --- | --- |
| `POST /api/v1/sos/messages` | Version 1 only; requires reporter submission permission and household membership. |
| `POST /api/v1/sos/synthetic/messages` | Version 1 or 2; requires incident read and synthetic submission permissions, the enabled synthetic channel, and exactly one coordinator scope when creating. |

Both envelopes have an integer `schema_version`; UUID `message_id` and
`report_id`; optional UUID `household_id`; positive integer `report_version`;
optional positive integer `expected_case_version`; offset-bearing `created_at`
timestamp; and `payload`. For initial submission use report version 1 and omit
`expected_case_version`. The ordinary endpoint requires an eligible household;
the synthetic endpoint creates its household and scope server-side.

Both payloads have:

- `description`: nonblank, at most 4,000 characters.
- `categories`: one to three unique choices from `medical_assistance`, `evacuation`, `other`.
- `people_count`: integer 1–1,000.
- `location`: finite numeric `latitude` (−90 to 90) and `longitude`
  (−180 to 180), `confirmed: true`, and optional `label` (up to 200 characters).
- Optional `household_label` (up to 100 characters) and `contact` (up to 200).

Version 2 adds required `payload.metadata`. Its text is trimmed; use `unknown`
for explicitly unknown required free-text choices and omit or send `null` for
optional text and accuracy.

| Fields | Values |
| --- | --- |
| `reporter_type` | Required: `individual`, `caregiver`, `other`, `unknown`. |
| `source`, `emergency_type` | Required: nonblank free text, up to 100 characters each. |
| `reporter_name`, `relationship` | Up to 100 characters each. A caregiver must supply a relationship or `unknown`. |
| `address`, `locality`, `landmark` | Up to 200 characters each. |
| `hazards`, `support_notes` | Up to 1,000 characters each. |
| `accuracy_m` | Finite, nonnegative number of metres. |
| `medical`, `mobility`, `evacuation`, `accessible_transport`, `shelter` | `yes`, `no`, or `unknown`; omitted fields default to `unknown`. |

Unknown fields are rejected. `source` and the reporter fields describe the
reported circumstances. The service derives the authenticated actor, channel,
scope and synthetic provenance.

A v2 correction submits a full reviewed payload with a new message ID, the same
report ID, the next report version, the last observed case version as
`expected_case_version`, and a top-level `correction_reason` of 1–100 characters
after trimming. Omit the reason for new reports. Only the original submitting
coordinator can correct an in-scope synthetic report while the channel remains
enabled. A report with an accepted v2 revision requires v2 for subsequent
corrections. Previously accepted v1 messages still replay.

An accepted submission returns `201` and the committed receipt; an authorized
retry with the same normalized message returns `200` and the same receipt.
Receipts carry `message_id`, `report_id`, `report_version`, `case_id`,
`case_version` and service `received_at`. Timestamp offsets and category order
are normalized. A changed message under the same ID or a stale version returns
`409`. Reload and review again before submitting a new correction. Exact retries
do not create revisions or history. `GET /api/v1/sos/messages/{message_id}/receipt`
checks live access to an accepted receipt.

## Incident directory and detail

`GET /api/v1/incidents` accepts query parameters. `POST /api/v1/incidents/search`
accepts a JSON object with the same controls except legacy `status`, which
remains GET-only and matches any response dimension. Use the POST for private
search terms so they stay out of the URL; application logs omit terms and bodies.
Omit unused controls.

- `search` matches case ID, report ID or a current location field; `location`
  matches only the current location label, locality, address or landmark.
  Both are case-insensitive literal substring searches (up to 200 characters).
  Contact and other household fields are neither matched nor returned in rows.
- `category` matches a current reported assistance category. `delivery`,
  `team` and `rescue` match their respective states separately (initially
  `received`, `not_assigned`, `not_started`). Distinct filters are combined with AND.
- `from_date` and `to_date` accept UTC dates in `YYYY-MM-DD` format. They filter
  on first receipt, inclusive from midnight and exclusive at the ending
  midnight. Either can be omitted. When both are supplied the end must follow
  the start. To include a calendar day, use the following day as the end.
- `sort` is `first_received_at`, `received_at`, `people_count` or `id`;
  `direction` is `asc` or `desc`. Default is latest received first.
  Case ID in the same direction breaks ties. `page` starts at 1 and
  `page_size` defaults to 25 with a maximum of 100.

`total` counts distinct matching cases before paging. `newly_received` counts
those whose first receipt is in `[period_start, period_end)`, independently of
page size. With no date filter the period is today in UTC and the directory
remains unrestricted by date. With a selected range the card uses those bounds;
an unbounded endpoint is `null`. To drill down from the default card, apply
its period as date filters while retaining the other filters. Active rescue
and resolution counts remain `null`.

`source_count` counts matching reports before grouping. Linked cases appear
once, represented by the first matching report in sort order. An exact source
ID search can therefore return a linked member. The directory's first receipt
and receipt period use the earliest service receipt across the group. Detail
keeps each report's own timestamps. People and reported needs belong to the
displayed source; never sum them to estimate demand across linked reports.

`verification` accepts `pending`, `confirmed`, `corrected`, `deferred`,
`clarification` or `reassessment` on the matching source. Use `initial_review: true` for
the `awaiting_verification` drill-down: any member still lacks an initial
confirmation or correction. `urgency` matches the group's confirmed level.
`overdue: true` selects groups with an open alert, including acknowledged
ones. The overdue count remains `null` if evaluation is disabled, any scope
lacks a policy or successful sweep, or its sweep is more than two configured
intervals old. In that state an explicit overdue filter returns `409`
(`overdue_unavailable`). Recorded alerts remain inspectable. All counts use one
repeatable-read snapshot before pagination.
Compare `snapshot` on drill-down to detect intervening changes. Detail
includes `coordination.history` alongside original source events. See
[review API](phase3-api.md) for decision fields.

Rows contain first and latest receipt, current people count, location label,
reported emergency type and independent response states. Legacy absent
metadata and absent summary labels are `null`. Calculate “Time since first
receipt” from `first_received_at` to service `observed_at`; a correction never
restarts that clock. These are service timestamps, not rescue deadlines.
`can_create` indicates current eligibility for synthetic creation.

If a legacy source lacks revision one, `original` and `first_received_at`
are null. The current report remains inspectable with a missing-receipt
warning. The service withholds the rank and calculated deadline.

`GET /api/v1/incidents/{id}` returns the scoped `household_id` for source
comparison (omitted from directory rows), authorized original and current revision
payloads (including metadata when available), reported categories, verified
needs, history ordered by time then event ID, and `can_correct` for that case.
Unavailable or unrelated cases return the same `404` as absent cases.

For an eligible original synthetic submitter, a conflict history event can
include `conflict_evidence`: `message_id` (UUID string), `expected_case_version`
(integer or `null`), `people_count` (integer), and `categories` (array of strings).
The event's `report_version` is the attempted version, and its `case_version`
is the service's observed version. A retry of the rejected message does not
duplicate the event or replace the first recorded values. A message ID recorded
as rejected in this projection cannot later commit with changed versions or a
different report. Use a fresh ID after review. Exact accepted replays still
return the original receipt. Rejected free text,
correction reasons, identity claims, contacts and locations are not retained
in this evidence. The projection is `null` for other readers, when correction
eligibility is lost, on legacy events without evidence, and when a reused
message ID belongs to a different report. Directory and accepted revisions
never include conflict evidence.

## Deployment and rollback

Apply Alembic revisions through `head` before deploying
the compatible API, then deploy the dashboard. `REACH_ENABLE_SYNTHETIC_SOS`
defaults to disabled.
If rolling back the dashboard, disable synthetic writes as needed and keep
the compatible API and migrations while v2 records exist. Downgrading below
`0005_sos_conflict_evidence` drops the optional evidence but preserves history
events. Downgrading below
`0004_sos_metadata` drops the revision metadata projection. Test downgrades
only on disposable copies.
