# Incident Case Management Delta

## Purpose

Give authorized REACH coordinators a live, traceable view of accepted SOS cases while separating verified progress from delivery and reported information.

## ADDED Requirements

### Requirement: Stable case identity and distinct states
An accepted report SHALL link to a stable case. The service and dashboard SHALL represent delivery, team acceptance and rescue progress separately. Intake and corrections SHALL NOT create assignments, record team acceptance or advance rescue progress.

#### Scenario: First receipt does not imply a rescue
- **GIVEN** a fresh accepted SOS
- **WHEN** a coordinator opens the incident
- **THEN** receipt is shown separately from team acceptance and rescue progress; neither is advanced, and no button offers a rescue transition.

### Requirement: Permission-scoped incident reads
The service SHALL enforce live grants and record scope on case list, detail, source report, receipt and history reads. Scope SHALL filter results before search, counts or pagination, and responses SHALL omit fields not authorized for the caller's purpose. Administrative account grants alone SHALL NOT grant incident access.

#### Scenario: Directory and direct access respect scope
- **GIVEN** a signed-out caller, a user without a case grant, and a coordinator with cases inside and outside their scope
- **WHEN** they request the directory, direct record URLs and history
- **THEN** the first two are denied; the coordinator gets only authorized records, counts and fields, and an out-of-scope ID does not disclose the record's existence.

### Requirement: Live incident directory and detail
The authenticated dashboard SHALL display authorized backend cases with searchable, filterable and paginated results, case detail and status history. It SHALL show loading, empty and retryable error states without replacing failed or empty responses with preview data.

#### Scenario: Search and inspect the live case
- **GIVEN** several authorized cases and a coordinator using the real dashboard
- **WHEN** they search and filter, page through results and open a case
- **THEN** only matching server records appear with stable ordering, and detail shows the current report version, authorized provenance, separate states and associated history.

#### Scenario: Empty directory and unavailable service
- **GIVEN** no records match a filter, or the backend becomes unavailable
- **WHEN** the coordinator loads the directory or a case
- **THEN** empty results and failures are distinct, retry is available on failure and no mock cases or stale detail are shown as current.

### Requirement: Traceable case history and needs
Authorized detail SHALL distinguish the original report, current accepted information, reporter-confirmed needs, coordinator-verified needs and unresolved conflicts. Accepted updates SHALL retain event ID, actor, time and affected version. Authorized conflict history SHALL show safe reasons without presenting rejected values as current.

#### Scenario: Current case and conflict history disagree safely
- **GIVEN** an accepted report, a newer accepted correction and an authorized stale correction
- **WHEN** the coordinator opens the current case and its history
- **THEN** the current view reflects only the accepted correction; the original remains attributable and the stale attempt is visible as a conflict, not a state change. Reporter confirmation is not labelled coordinator verification.
