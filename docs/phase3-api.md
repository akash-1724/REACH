# Coordinator review API

Use the current authenticated browser session, same-origin `Origin` on every
POST and `Cache-Control: no-store`. The [access matrix](phase3-access.md)
lists the required grants. A hidden case or scope returns `404`; session
expiry returns `401` and a missing permission returns `403`. On denial,
discard both sides of comparisons and any associated draft or cached receipt.

Read `alert_due_at` and `detected_at` from the row for the displayed
`alert_id`. Both timestamps are nullable. A linked source's own history
may lack the detection event. `due_at` is the current projected deadline.
After an alert changes, discard the old decision and review the new cycle.

New override and withdrawal receipts include `previous_effective_rank`
and `effective_rank` in `details`. They describe the ranked order immediately
before and after the action. `position` and `previous_position` are requested
targets. Older receipts cannot establish the effective transition from these
targets alone.

`POST /priority/preview` is mandatory before a policy change. Send the same
command, including version, reason and action ID, for confirmation. Only the
latest preview per actor and scope is valid. The service stores a fingerprint
of the command and impact, discarding it on commit. Changed impact, stale
version or missing preview requires renewed review (`409`). Exact replay
of an authorised committed command still returns its original receipt.

`POST /verification/evidence` accepts `scope_id` and `case_id` and returns
`{version,items}`. Each item identifies the rule, rule version, observation
time, source reference, optional compared source and the values being checked.
Read this alongside the current search snapshot and incident detail; refresh
if the versions diverge. `/alerts/search` and `/alerts/actions` are aliases
for the priority search and coordinated action endpoints respectively.

All routes below are relative to `/api/v1`. `GET /verification/scopes` returns `{items:[{id,name}]}`. `POST /verification/search` and `POST /priority/search` take `{scope_id,search?,filter?,sort?,page?,page_size?,case_id?}`. Text search covers IDs, description and location. Filter values: `all`, `pending`, `conflicting`, `stale`, `duplicates`, `reassessment`, `overdue`, `escalated`, `unranked`. Sort: `default`, `oldest`, `newest`. Page starts at 1, default size 25. Optional case_id fetches an exact source even when linked. Priority normally lists anchors only.

Response: `{items:Row[],total,page,page_size,version:string,observed_at,policy:Policy|null,last_sweep:string|null,sweep_seconds:number,policy_history:Event[]}`. The last policy event's action ID identifies the current policy version. `sweep_seconds` is the evaluator cadence (zero disables it). Times are UTC ISO strings. IDs are UUID strings. Policy: `{levels:[{name:string,followup_minutes:number,escalation_minutes:number}],stale_minutes:number}` ordered highest first. Intervals positive integers. Incident directory summaries use only the group, verification, priority and follow-up subset of `Row`; see [incident API](incident-api.md).

Row: `{id,report_id,case_version,report_version,synthetic,anchor_id,members:string[],candidates:string[],description,location_label:string|null,people_count,categories:string[],created_at,first_received_at,verification:string,verified_needs:string[]|null,flags:string[],stale:boolean|null,urgency:string|null,rank:number|null,effective_rank:number|null,override_position:number|null,waiting_since:string|null,due_at:string|null,alert_id:string|null,acknowledged:boolean,escalated:boolean,escalate_at:string|null,blockers:string[],history:Event[]}`. Verification values: `pending`, `confirmed`, `corrected`, `deferred`, `clarification`, `reassessment`. Event: `{action_id,kind,actor_id:string|null,at,reason,case_id:string|null,other_id:string|null,details:object}`. Fetch original/current evidence from existing incident detail. Directory and detail include `coordination:Row` and `scope_id`; directory adds `overdue:number|null`, `awaiting_verification:number`, `urgencies:string[]`, `snapshot:string`; optional search filters `verification`, `urgency`, `overdue` (boolean).

`POST /verification/actions` handles decisions. Body `{scope_id,version,action_id,kind,reason,case_id?,other_id?,needs?,urgency?,position?,policy?,alert_id?}`. All writes require the opaque scope version returned by search and a new UUID action_id. Exact authorised retries return the original Event. Stale versions or changed reuse return 409. Kinds: `confirm` (use source categories), `correct` (needs array), `defer`, `clarify` (reason includes question), `candidate`, `separate`, `link` (case_id is anchor), `unlink` (other_id is member), `policy`, `urgency`, `override`, `withdraw`, `acknowledge`, `escalate`, `followup`. Alert actions require current alert_id. All reasons required. `POST /priority/preview` accepts the policy command and returns `{affected:number,overdue:number}` without changing policy.
