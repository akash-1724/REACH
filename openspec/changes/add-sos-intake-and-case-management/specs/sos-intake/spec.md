# SOS Intake Delta

## Purpose

Accept structured SOS messages into the authoritative REACH service and preserve their identity, source data and delivery evidence across retries and restarts.

## ADDED Requirements

### Requirement: Structured report validation
The service SHALL validate the versioned message envelope, distress description, manually selected assistance categories, reporter-confirmed location and structured household details before accepting an SOS. Invalid input SHALL return safe field feedback without recording an accepted report or issuing a receipt.

#### Scenario: Multiple manually confirmed needs
- **GIVEN** an eligible reporter and a valid household submission with a confirmed location
- **WHEN** the reporter sends a distress description with two allowed categories
- **THEN** both categories are retained as reporter-confirmed needs and neither is marked coordinator-verified or used to dispatch a team.

#### Scenario: Malformed structured SOS
- **GIVEN** an authenticated reporter
- **WHEN** a submission contains an unknown category, unconfirmed or out-of-range coordinates, invalid household fields, or an invalid identifier or timestamp
- **THEN** the API returns a safe validation error with no receipt and no partial household, case or accepted message writes.

### Requirement: Durable receipt and provenance
The service SHALL commit the source report revision, household and case links, message, needs and event history before issuing a receipt. The receipt SHALL identify the report, message, accepted report version, case and accepted case version, and server receipt time. Original source content, actor and creation time SHALL remain distinguishable from the authoritative receipt time and current case view.

#### Scenario: Delayed report survives restart
- **GIVEN** a report created earlier than its submission time
- **WHEN** the service accepts it and subsequently restarts against the same database
- **THEN** its matching receipt, original source values, actor and both times still exist under the same report and case identifiers and the two times retain distinct meanings.

#### Scenario: Storage failure before commit
- **GIVEN** a valid request whose transaction cannot commit
- **WHEN** the service responds
- **THEN** it returns a retryable error without a receipt or a partial accepted case; a later authorized retry can commit once.

### Requirement: Idempotent message processing
Authorized retries of the same message and equivalent normalized payload SHALL return the original receipt without duplicate effects, including under concurrent submission. Reusing an identifier for different content SHALL produce a conflict, not a new receipt or update. Different report identifiers SHALL NOT be merged by similarities in content.

#### Scenario: Retry after a lost receipt
- **GIVEN** an accepted message whose acknowledgement did not reach the client
- **WHEN** the same actor retries the same message and payload, including concurrent retries
- **THEN** each authorized replay returns the same receipt, including after a later revision, without creating extra case, need or accepted-event rows.

#### Scenario: Conflicting identity reuse
- **GIVEN** an accepted message
- **WHEN** the same message ID is reused with changed content or a different message ID reuses its report version
- **THEN** the service returns a conflict and leaves the accepted data unchanged.

#### Scenario: Similar reports are not merged
- **GIVEN** two independent valid reports describing similar distress
- **WHEN** both are accepted with distinct identifiers
- **THEN** both source reports remain distinct and no duplicate-review or merge decision is inferred.

### Requirement: Version-checked report corrections
A correction SHALL preserve the report ID, use a new message ID and the next report version, and name the expected current case version. The service SHALL compare versions and apply the correction atomically. Stale or conflicting authorized corrections SHALL retain a reason without overwriting current information or receiving an accepted receipt.

#### Scenario: Current correction preserves history
- **GIVEN** an accepted report and its current versions
- **WHEN** its authorized reporter sends a valid correction using those versions
- **THEN** the same case links to a new immutable report revision and need snapshot, the earlier revision stays readable within scope, and the case history records the accepted change.

#### Scenario: Delayed or competing correction
- **GIVEN** that one of two different edits based on the same current version commits
- **WHEN** the other edit arrives or finishes later
- **THEN** the service rejects it as a conflict with safe reconciliation information, records its outcome once, and leaves the accepted revision, case version and current needs unchanged.

### Requirement: Scoped reporters and synthetic intake
The service SHALL derive the actor from the current session and enforce report and household scope. The synthetic entry point SHALL be loopback-only, explicitly enabled and limited to authorized coordinators. It SHALL use the same validation, identifiers and durable write path, marking synthetic provenance server-side.

#### Scenario: Coordinator submits a synthetic report
- **GIVEN** the synthetic entry point is enabled on loopback and the coordinator has the intake grant
- **WHEN** they submit a synthetic report from the dashboard
- **THEN** they receive a matching authoritative receipt and see the resulting case in the live directory, attributed to their account and marked synthetic.

#### Scenario: Disabled or unauthorized synthetic intake
- **GIVEN** the entry point is disabled or the caller lacks the required grant
- **WHEN** the caller attempts synthetic intake directly
- **THEN** the endpoint is unavailable when disabled or returns the appropriate 401/403 when enabled, without changing stored records.

#### Scenario: Reporter crosses household boundaries
- **GIVEN** a reporter without access to another household or report, including a caregiver without a delegated relationship
- **WHEN** they try to submit or correct a report against that scope or retrieve its receipt
- **THEN** the service rejects the request without disclosing protected records or changing state.
