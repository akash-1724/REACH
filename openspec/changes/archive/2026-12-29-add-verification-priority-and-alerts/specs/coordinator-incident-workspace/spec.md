# Incident workspace integration

## MODIFIED Requirements

### Requirement: Truthful summaries and elapsed time
The service SHALL supply scoped counts independently of page size and a service observation time. Newly received SHALL count distinct cases first received during the displayed period. Waiting time SHALL be labelled with its reference and SHALL NOT restart on correction. Initial review and overdue counts SHALL use authoritative review and follow-up records.

#### Scenario: Inspecting newly received cases
- **WHEN** a coordinator opens the directory without a date range
- **THEN** Newly received identifies today in UTC, and selecting it applies that original receipt range while retaining other filters
- **AND** an explicit receipt range replaces today for the card and its matching records.

#### Scenario: Operational states lack evidence
- **WHEN** awaiting verification, active rescue or resolved counts lack authoritative states
- **THEN** corresponding summaries show unavailable information without links or invented zeros
- **AND** priority, verification and assigned-team filters appear only with their respective server contracts.

#### Scenario: A report is corrected
- **WHEN** an accepted revision has a later receipt
- **THEN** the directory distinguishes first receipt from latest update and shows elapsed time since first receipt at the service observation time, or Unknown for missing or inconsistent times.

#### Scenario: Inspect initial review and overdue work
- **WHEN** the coordinator selects Awaiting verification or Overdue
- **THEN** the matching scoped results use the count's criteria and observation time, counting a shared case once for any member lacking an initial confirmation or correction, or once for its open overdue cycle respectively.
- **AND** report-level source counts remain distinguishable from distinct-case counts; linked reports do not inflate queues, incident totals or resource demand.
- **AND** subsequent reassessment is distinguishable from initial review; unavailable or partial results never imply zero.

## ADDED Requirements

### Requirement: Connected incident decisions
The directory SHALL support combined verification, confirmed urgency and overdue filters, show authoritative priority and verification labels and link permitted users between details, verification and alerts. Existing report search, receipts, aliases and separate operational states SHALL remain usable.

#### Scenario: Inspect and return
- **WHEN** a coordinator opens a filtered case, reviews a decision and returns
- **THEN** the directory refreshes affected rows, counts and eligibility, retains applicable selection and filters, and explains changes in membership or queue position.
- **AND** details distinguish reported and verified needs and show accessible decision, association, urgency, override and alert history without widening conflict-evidence access.

#### Scenario: Restricted entry
- **WHEN** a user lacks the required grant or an authoritative service is unavailable
- **THEN** navigation, deep links and controls respect that restriction; service failure offers honest recovery and no placeholder action or fabricated result.
- **AND** each action control requires its own grant independently of page access, with the service enforcing the same grant on submission.

### Requirement: Responsive review and recovery
Verification and alerts SHALL retain the incident workspace's default light appearance, dark and system choices, keyboard operation, accessible contrast, labelled states, voluntary draft protection and forced access clearing.

#### Scenario: Desktop and mobile comparison
- **WHEN** a keyboard or touch user compares evidence and confirms or cancels a decision at phone, intermediate or desktop widths
- **THEN** source labels, changed fields, reasons, focus and actions remain visible in both themes without page overflow, clipped selections or colour-only cues.
- **AND** each confirmation is keyboard reachable and cancellable at 320 and 390 CSS pixels in light and dark mode.

#### Scenario: Failed or delayed response
- **WHEN** a request fails or an older response arrives after filters or identity changed
- **THEN** the view distinguishes loading, failure, stale authorised data and successful empty results, ignores superseded data and retains confirmed action receipts through transient refresh failures.
