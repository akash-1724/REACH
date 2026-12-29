# priority-and-alerts Specification

## Purpose

Explain the order of requests and identify overdue follow-up while keeping operational safety constraints independent of priority.

## Requirements

### Requirement: Coordinator policy
Authorised coordinators SHALL configure a versioned policy per scope for ordered urgency levels, stale intervals, positive follow-up thresholds and a positive escalation interval per level. Authoritative queue waiting SHALL start at first service receipt. Changes SHALL require a reason and a preview of affected work.

#### Scenario: Missing or invalid policy
- **WHEN** no policy exists or a proposed policy has duplicate levels, invalid follow-up or escalation intervals or unmapped current urgency values
- **THEN** no invented defaults apply, invalid writes leave the prior policy intact and unavailable calculations explain what is missing. Manual review and intake remain available.

#### Scenario: Policy changes
- **WHEN** a permitted coordinator commits a valid policy against the current version
- **THEN** the service records actor, time, reason and previous values, recalculates affected positions and deadlines and retains the policy behind historical results.

### Requirement: Explainable request queue
`/coordinator/alerts` SHALL order eligible shared cases within a scope by coordinator-confirmed urgency, then longest elapsed wait from first service receipt, then stable case ID. It SHALL expose calculated and effective positions, rule version, time basis, escalation state, as-of time and known blockers.

#### Scenario: Delayed delivery and ties
- **WHEN** a report arrives late or is corrected
- **THEN** original creation and first service receipt remain separately visible; only first service receipt determines queue waiting and overdue deadlines without resetting on correction. Creation time can reveal delay but cannot lower or raise rank.
- **AND** equal urgency and wait produce stable positions across pages and filters.

#### Scenario: Unconfirmed or inconsistent inputs
- **WHEN** urgency lacks confirmation or first service receipt is missing, future or inconsistent
- **THEN** the request remains accessible for review with a reason and no inferred low priority, negative wait or fabricated deadline.

#### Scenario: Unreliable device clock
- **WHEN** the device's reported creation time is absent, after service receipt or implausibly early
- **THEN** the service shows the reported value and an inspectable clock warning, without using it for ranking, deadline or elapsed-wait calculations.

#### Scenario: Relevant evidence changes
- **WHEN** an authorised decision revises urgency, verified needs or group membership
- **THEN** the service recalculates affected queue information from current confirmed inputs, highlights pending reassessment and preserves previous decisions.

### Requirement: Linked overdue alerts
The service SHALL create a single durable linked alert per due follow-up cycle when server time reaches its deadline, independently of page visits. The alert SHALL show case, reference, deadline, threshold, elapsed time, state and action history.

#### Scenario: Deadline boundary and recovery
- **WHEN** server time is before, exactly at or after the configured deadline, including after a service restart
- **THEN** no early alert appears and the first due evaluation creates one alert; concurrent evaluations and repeated refreshes create no duplicates.

#### Scenario: Same unresolved condition
- **WHEN** a policy recalculation, restart, linked duplicate or repeated sweep observes an already open overdue condition
- **THEN** it updates the existing condition's assessment and history without producing a second open alert; after reversal, each source remains traceable without multiplying group demand.
- **AND** every member receives the active alert's original due and detection timestamps directly, even when its own history lacks the detection event.

#### Scenario: Acknowledge, escalate and follow up
- **WHEN** an authorised coordinator acknowledges or escalates an open alert with a reason
- **THEN** the action records actor and time, the overdue condition remains visible and neither action implies dispatch, rescue or resolution.
- **AND** a recorded follow-up closes that cycle, preserves its history and schedules the next applicable deadline without resetting total waiting time.

#### Scenario: Acknowledgement is not resolution
- **WHEN** an overdue alert is acknowledged without a documented follow-up
- **THEN** its deadline and overdue status remain active; acknowledgement does not complete the incident, verify a need, accept a team or close the alert.

### Requirement: Starvation prevention
The service SHALL promote an unresolved overdue condition to a separate review/escalation lane when its configured escalation interval is reached. The service SHALL NOT change confirmed urgency or bypass mandatory safety constraints.

#### Scenario: Lower-urgency wait exceeds escalation threshold
- **WHEN** an eligible lower-urgency case remains overdue through its configured escalation interval
- **THEN** it is visible in a bounded coordinator-review lane ahead of unreviewed routine work, with the original urgency, elapsed wait, threshold and reason shown; a reviewer must record a follow-up or justified disposition.

#### Scenario: Repeated acknowledgements
- **WHEN** the same unresolved condition is acknowledged repeatedly or an escalation evaluation runs after restart
- **THEN** no new alert or urgency decision is created, and the case remains in the review lane until a recorded follow-up or authorised resolution.

### Requirement: Accountable priority intervention
The service SHALL distinguish confirmed urgency changes from temporary queue overrides. Both SHALL require live authority, current versions, explicit confirmation and a reason. Neither SHALL bypass capability, capacity, availability or prerequisite checks.

#### Scenario: Override or withdraw
- **WHEN** a coordinator changes urgency, moves a ranked case to a justified position or withdraws the override
- **THEN** the service records the old and new values, actor, time, reason and applicable rule; the dashboard explains both underlying and effective order and the override's end condition.
- **AND** an urgent blocked request retains its evidenced blocker; absent resource data cannot establish readiness.
- **AND** history distinguishes requested position from the actual effective positions immediately before and after each move or withdrawal, including overlapping moves.

#### Scenario: Disconnected or conflicting edit
- **WHEN** connectivity is lost, a response is uncertain or another coordinator changes the queue first
- **THEN** the edit remains visibly unconfirmed, the last confirmed state stays distinct and no change takes effect locally. Reconnection requires server revalidation, exact retry for uncertain writes or renewed confirmation after a conflict.
- **AND** competing moves cannot overwrite each other, a lost policy receipt is replayable and a changed alert requires review of the new cycle.
