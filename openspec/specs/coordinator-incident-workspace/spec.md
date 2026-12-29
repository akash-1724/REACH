# coordinator-incident-workspace Specification

## Purpose

Let authorised coordinators find and inspect scoped incidents and review synthetic reports and corrections with reliable receipts and traceable source information.

## Requirements

### Requirement: Safe recovery after corrective writes
The workspace SHALL discard inaccessible snapshots and retain authorised receipts independently of transient read failures.

#### Scenario: Correction or comparison loses record access
- **WHEN** a correction or comparison reports concealed denial or lost eligibility
- **THEN** prior detail, draft and selection disappear and Cancel cannot reveal them without a fresh authorised retrieval.

#### Scenario: Receipt followed by unavailable detail
- **WHEN** a validated correction receipt is followed by a failed refresh
- **THEN** the receipt stays visible with a distinct read error and retry only retrieves the case.
- **AND** an incomplete successful HTTP response or a different case identity counts as a failed read.

### Requirement: Minimal conflict evidence
The service SHALL retain bounded source evidence for rejected conflicting revisions independently of accepted reports and expose it only to the submitting coordinator with current scoped correction eligibility.

#### Scenario: Authorised conflict inspection
- **WHEN** a conflicting correction is retried and the author later inspects History
- **THEN** one durable event identifies the attempted message, expected and observed versions, actor, time, reason, proposed categories and people count without storing rejected private text, contact or coordinates.
- **AND** a recorded rejected message ID cannot subsequently commit even with a valid expected version; renewed review requires a new ID. Exact replays of previously accepted messages retain their receipts.

#### Scenario: Other reader or lost eligibility
- **WHEN** a different reader inspects history or correction eligibility ends
- **THEN** the private projection is absent, and no list, count or accepted revision contains it.

### Requirement: Adaptive dashboard controls
The dashboard SHALL preserve readable controls across screen sizes, accessible theme selection and essential safety information without redundant development labels.

#### Scenario: Intermediate and narrow widths
- **WHEN** the available width changes, including at 1024 CSS pixels with the sidebar open
- **THEN** selected options remain readable, unavailable counts share a noninteractive notice, wide results retain an identifier and scroll cue, and phone results stack.

#### Scenario: Appearance and public safety
- **WHEN** a user enters through welcome and login and selects Light, Dark or System from the account menu
- **THEN** essential safety notices and synthetic provenance remain, redundant development terminology is absent and the preference persists on reload.

### Requirement: Concurrent dashboard responsiveness
The loopback dashboard SHALL meet the SRS §5.1 two-second filter and status-view target under the Phase 2 workload.

#### Scenario: Five concurrent users
- **WHEN** five separately authenticated coordinators concurrently filter and inspect statuses across 100 current unresolved synthetic cases
- **THEN** each measured interaction renders the expected server-backed result within two seconds, with timings and workload recorded.

### Requirement: Scoped workspace access
The dashboard SHALL require `incident:read` for directory and detail routes. The service SHALL enforce current permissions and record scope before matching, counting, ordering, paging or disclosing details, history or action eligibility.

#### Scenario: Restricted reader or unrelated administrator
- **WHEN** a reader searches for a case in another scope or requests its detail
- **THEN** it contributes no matches or counts and its detail is indistinguishable from an absent case
- **AND** an account administrator without incident access sees no incident navigation or protected content on direct entry.

#### Scenario: Session or access changes
- **WHEN** a protected request reports expired authentication or lost access
- **THEN** protected results and drafts are cleared, expired sessions return to sign-in, and denied access triggers grant revalidation and an access message without retrying a write.

### Requirement: Searchable incident directory
`/coordinator/incidents` SHALL support refresh, scoped case and report ID search, permitted location search, category, receipt date and distinct response filters, sorting, pagination, result count, clear filters and keyboard selection. Matching and ordering SHALL cover the entire authorised result set.

#### Scenario: Combining filters and paging
- **WHEN** a coordinator combines search, category, location, receipt range and a delivery, team acceptance or rescue filter
- **THEN** all selected criteria apply together, ties have stable case ID ordering, and changing filters resets to page one
- **AND** refresh retains current controls and a late response cannot replace newer results.

#### Scenario: Sensitive fields
- **WHEN** contact search lacks explicit permission and a private search contract
- **THEN** no contact filter or matching by contact is available and the directory omits contact information
- **AND** private search terms are absent from dashboard addresses and persistent browser storage.

#### Scenario: Returning from inspection
- **WHEN** a user opens a selected case and returns through Back, the parent breadcrumb or the directory link
- **THEN** the same session restores the search, filters, sort, page and selection where still applicable
- **AND** legacy `/dashboard/incidents` list, synthetic and detail bookmarks retain identifiers, query and fragment on canonical redirect.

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

### Requirement: Guarded coordinator intake
Add Incident SHALL identify itself as synthetic before data entry and submission. It SHALL require incident read, synthetic submission permission, enabled synthetic intake and exactly one eligible scope for creation. The service SHALL derive actor, scope and synthetic provenance independently of reported source.

#### Scenario: Intake is unavailable
- **WHEN** a prerequisite is missing or disabled
- **THEN** creation is unavailable from the list and direct route, a rejected submission writes no report, and the ordinary reporter endpoint is never used as a fallback.

#### Scenario: Reviewing structured input
- **WHEN** a coordinator enters reporter name, contact, reporter type, original source, applicable caregiver relationship, emergency type, description, assistance categories, people count, hazards, address, locality, landmark, coordinates, optional accuracy and household requirements
- **THEN** review presents the entered information and explicit unknowns, including medical, mobility, evacuation, accessible transport, shelter and additional support needs
- **AND** the coordinator can edit or cancel before explicitly submitting; reported relationships grant no access.

#### Scenario: Invalid or unconfirmed information
- **WHEN** required fields are missing, coordinates are invalid or unconfirmed, quantities are invalid or categories repeat
- **THEN** field-specific feedback is accessible, edits survive validation, and the service rejects invalid submissions without partial writes
- **AND** changing coordinates requires fresh confirmation and manual entry works without mapping or AI.

### Requirement: Reliable submission and replay
The workspace SHALL preserve a stable report ID and an immutable message per submitted revision, prevent duplicate submissions and show success only for a validated committed receipt. Existing v1 submissions and authorised replays SHALL remain compatible.

#### Scenario: Response is lost
- **WHEN** the service outcome is uncertain after submission
- **THEN** the user sees Awaiting confirmation and can retry the same envelope including IDs, timestamp, version and content
- **AND** concurrent or repeated identical authorised submissions produce one effect and return the same receipt; changed content under the same message ID yields a conflict.

#### Scenario: Receipt is confirmed
- **WHEN** an initial submission or authorised replay returns a matching receipt
- **THEN** the workspace shows the message, report and case identifiers, report and case versions, server receipt time, synthetic label and scoped detail link
- **AND** receipt alone changes no verification, assignment, rescue or resolution state.

### Requirement: Reasoned source corrections
The dashboard SHALL allow an eligible original submitting coordinator to correct an in-scope synthetic report with a reason, fresh message ID, unchanged report ID, next report version and expected case version. The service SHALL recheck eligibility and preserve the original revision.

#### Scenario: Accepted correction
- **WHEN** an eligible coordinator reviews and submits a valid correction against current versions
- **THEN** the current revision, reason, actor, versions, time, receipt and history are committed together, the original remains viewable and an exact retry adds no history.

#### Scenario: Conflicting or unauthorised correction
- **WHEN** another revision wins a race
- **THEN** the losing edit shows a conflict without success, preserves appropriate draft values and requires reload, comparison and renewed review before another submission
- **AND** another reader, an ordinary source report or a disabled synthetic channel cannot be edited through this workflow.

### Requirement: Evidence and status inspection
The directory SHALL show stable case ID, reported type or category, permitted location, people, priority, verification, response, team, elapsed time, receipt and permitted actions. `/coordinator/incidents/:id` SHALL provide Overview, Household, Assistance Needs and History with independent labelled delivery, verification, assignment, rescue and case states.

#### Scenario: Inspecting a legacy or corrected case
- **WHEN** a user opens a case
- **THEN** original and current data, source, actor, synthetic provenance, sender and service times, versions, reasons and chronological conflict history remain distinguishable
- **AND** reported household data and requested needs remain separate from confirmed information, suggestions and verified needs; missing information reads Unknown.

#### Scenario: Later workflows are unavailable
- **WHEN** there is no service support for verification decisions, urgency, duplicate comparison, mapping, rescue plans, assignment, shelter placement or resolution
- **THEN** the workspace offers no corresponding action or empty destination, and shows no inferred priority, team acceptance, rescue completion or resolution.

### Requirement: Light and readable incident workspace
The incident directory, intake, review and case details SHALL default to light surfaces with dark text, restrained borders and clear visual hierarchy. Selection and operational status SHALL remain distinguishable without colour alone. The existing dark theme SHALL remain usable.

#### Scenario: Inspecting a selected incident
- **WHEN** a coordinator selects a row in the light theme
- **THEN** a pale highlight and a visible non-colour marker identify selection independently of labelled status badges and keyboard focus.

#### Scenario: Reviewing information across themes
- **WHEN** a coordinator views the directory, form, review or detail in either theme
- **THEN** normal text including badge labels meets 4.5:1 contrast and essential control boundaries and focus indicators meet 3:1 against adjacent colours.

### Requirement: Accessible recovery and draft protection
The workspace SHALL support keyboard and narrow-screen use, labelled loading, empty and failure states, retry and protection of unsaved edits during voluntary navigation.

#### Scenario: Empty and failed requests
- **WHEN** an unfiltered query succeeds with zero cases
- **THEN** the directory shows “No incidents received”; a filtered empty result shows “No matching records”
- **AND** unavailable requests show failure and retry, with any retained data labelled by its last confirmed time.

#### Scenario: Leaving a draft
- **WHEN** a user cancels, follows a link, navigates back, closes the page or voluntarily signs out with unsaved incident edits
- **THEN** the user can stay and keep edits or confirm discard before leaving, while forced session expiry remains immediate.

#### Scenario: Narrow nested page
- **WHEN** a keyboard user inspects detail or intake at 320, 360 or 390 CSS pixels wide
- **THEN** breadcrumbs, title and account controls do not overlap, the page has no horizontal overflow, and focus remains visible through tabs, review, errors and confirmation dialogs.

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
