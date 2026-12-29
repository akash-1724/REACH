# information-verification Specification

## Purpose

Let authorised coordinators assess conflicting evidence and record verified needs without changing source reports.

## Requirements

### Requirement: Scoped evidence review
The service SHALL restrict `/coordinator/verification`, its queries and actions to current coordinator grants and record scope. It SHALL provide searchable, sortable, paged queues for pending review, conflicting evidence, stale information and possible duplicates.

#### Scenario: Inspect a report
- **WHEN** a coordinator opens a review
- **THEN** original and current observations appear alongside the last confirmed decision and unresolved evidence, with source, report ID, version, event and receipt times, provenance and verification state.

#### Scenario: Access expires or changes
- **WHEN** a reviewer loses access during comparison or submission
- **THEN** the service discloses no protected history or counts, rejects changes and the dashboard clears protected data, selection and drafts before requiring fresh authorisation.

### Requirement: Explainable consistency checks
The service SHALL flag stale observations, contradictory explicit statuses and mismatched incident details with the rule, source versions, relevant values and evaluation time. Flags SHALL require human interpretation.

#### Scenario: Age reaches the configured interval
- **WHEN** the server observation time reaches the configured age limit for the latest applicable evidence
- **THEN** the stale queue identifies the time basis and threshold; absent configuration or unusable timestamps display an unavailable assessment with its reason.

#### Scenario: Observations disagree
- **WHEN** current comparable sources disagree on a known need status, people count or household identity, or a new report contradicts a confirmed value
- **THEN** the reviewer can inspect both values and their sources; unknowns and different delivery, assignment and rescue dimensions do not constitute contradictions.
- **AND** no flag changes a confirmed decision, establishes truth or links cases automatically.

### Requirement: Versioned human decisions
An authorised coordinator SHALL be able to confirm reported needs, correct the verified set, defer verification or request clarification. Each decision SHALL retain actor, service time, reason, source versions, previous decision and outcome. The original report and its correction permissions SHALL remain intact.

#### Scenario: Confirm or correct
- **WHEN** a coordinator submits a reviewed decision with a reason and supporting observations
- **THEN** the service commits the verified categories and decision history atomically, distinguishes an explicit empty set from unknown needs and refreshes affected queue information.

#### Scenario: Uncertainty persists
- **WHEN** review is deferred, clarification is requested or a newer source revision arrives
- **THEN** the unresolved work remains visible beside any prior confirmation, and a clarification request records the question and pending follow-up without claiming external delivery.

#### Scenario: Concurrent or repeated action
- **WHEN** the same decision is retried, its content changes under the same identity, or the reviewed evidence changed before submission
- **THEN** an authorised exact retry returns one original result; changed or stale commands cannot overwrite a newer decision and require comparison and renewed review.

#### Scenario: Conflicting decisions
- **WHEN** two coordinators submit different decisions against the same reviewed revision or an intake correction arrives during review
- **THEN** only one compatible decision commits against the expected versions, the other receives a conflict without a success receipt, and the original and winning decision remain visible for renewed comparison.
