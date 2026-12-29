# Coordination Dashboard Delta

## Purpose

Provide a consistent web entry and work area for REACH users, with navigation and account actions grounded in backend permissions and factual service status.

## ADDED Requirements

### Requirement: Public welcome and sign-in
The dashboard SHALL provide a public welcome at `/` and staff sign-in at `/login` using the existing authentication service. The welcome SHALL prioritise operational staff sign-in and SHALL NOT disclose private records, operational statistics, or unsupported access paths.

#### Scenario: Signed-out visitor opens the welcome page
- **WHEN** a visitor without an active session opens `/`
- **THEN** the welcome describes REACH and presents staff sign-in as the primary action
- **AND** it does not offer public coordinator registration, password recovery, or emergency submission where the backend has no approved public workflow.

#### Scenario: Sign-in receives an error
- **WHEN** a user submits incomplete fields, invalid credentials, or a request that fails because the API is unavailable
- **THEN** the form provides the appropriate validation or service feedback without opening a protected workspace.

#### Scenario: Session is already active
- **WHEN** a visitor with a server-confirmed active session opens `/` or `/login`
- **THEN** the visitor is redirected to their permitted landing page without signing in again.

### Requirement: Permission-aware routes and compatible bookmarks
The dashboard SHALL derive navigation, landing destinations, and route access from server-confirmed grants. It SHALL retain existing `/dashboard` bookmarks, including nested pages, and SHALL NOT display protected data before access is confirmed.

#### Scenario: Landing is chosen from available capabilities
- **WHEN** an authenticated user has the incident-read grant, only the management workspace grant among operational destinations, or only self-service access
- **THEN** the respective default destination is `/coordinator`, `/admin/users`, or `/profile`.

#### Scenario: An existing bookmark is opened
- **WHEN** an authorised user opens an existing incident, synthetic SOS, user create/detail, or profile URL under `/dashboard`
- **THEN** it opens the corresponding canonical page with its record identifier and relevant query or fragment retained.

#### Scenario: A direct URL is requested without the required grant
- **WHEN** an authenticated user opens a management, incident, or synthetic SOS route without its required grants
- **THEN** the dashboard displays an access message without rendering the page or fetching protected records; backend record-level authorization still applies to every protected request.

#### Scenario: An existing session expires or is revoked
- **WHEN** a protected operation receives a session-expired or unauthenticated response
- **THEN** protected content is no longer shown and the existing sign-in recovery flow remains available.

### Requirement: Responsive operational shell
The signed-in shell SHALL provide grouped navigation for supported pages, current page context, and direct access to sign out. It SHALL provide collapsible desktop navigation and a keyboard-accessible navigation drawer on narrow screens.

#### Scenario: Desktop navigation is collapsed
- **WHEN** the user collapses the fixed desktop sidebar
- **THEN** the active destination remains identifiable, each icon has an accessible name and a tooltip reachable by focus, and the main content uses the available space.

#### Scenario: Navigation is used on a narrow viewport
- **WHEN** a user opens and closes navigation by keyboard or chooses a nested destination
- **THEN** the drawer is usable without horizontal page overflow, focus is managed on close, and the header identifies the page and its available parent links.

#### Scenario: A feature is not yet available
- **WHEN** a signed-in user views navigation or header actions
- **THEN** only supported and permitted links and actions appear; unsupported search, notifications, counts, and module destinations do not appear.

### Requirement: Readiness reflects observed API results
The signed-in shell SHALL report backend readiness from real service checks, show when reconnection is being attempted, and display the last successful check when available after a disconnect. Readiness SHALL NOT be treated as session or sync confirmation.

#### Scenario: Readiness has not yet been confirmed
- **WHEN** the first check has not completed
- **THEN** the shell displays “Checking connection” without claiming a successful connection or displaying a timestamp.

#### Scenario: API or database becomes unavailable
- **WHEN** an observed readiness check times out, returns a malformed response, or fails because the API or its database is unavailable
- **THEN** the shell shows “Disconnected”, offers retry, and shows the most recent successful check time if known.

#### Scenario: A retry completes
- **WHEN** a retry starts after a failed check and then receives a successful readiness response
- **THEN** the shell shows “Reconnecting” while the retry is pending and “Connected” after success, without implying offline or sync functionality.

### Requirement: Shared accessible presentation
The welcome and live workflows SHALL use a restrained REACH design system, with deep-navy navigation, a light-slate default canvas, white cards, readable contrast, visible keyboard focus, and explicitly labelled statuses.

#### Scenario: A status is viewed without colour cues
- **WHEN** a user inspects an account or an incident
- **THEN** the text label distinguishes each status, including delivery, assignment acceptance, rescue progress, and synthetic provenance where applicable.

#### Scenario: Operational metrics are unavailable
- **WHEN** the user opens the coordinator overview before an operational aggregate is supported
- **THEN** the overview shows current workspace and account information without fabricated counts, alerts, charts, or timelines and never substitutes zero for unknown data.

### Requirement: Shared tables and forms preserve supported workflows
The dashboard SHALL use consistent loading, empty, unavailable, validation, and confirmation states in supported workflows. It SHALL preserve server-side account sorting, pagination, filtering, version checks, and existing authorization and mutation semantics.

#### Scenario: A filtered directory row is inspected
- **WHEN** an administrator searches, filters, sorts, or pages through users and then opens and returns from a user detail
- **THEN** the directory restores the previous controls and page and displays the backend matching count, with zero only for a successful empty query.

#### Scenario: A consequential account action is submitted
- **WHEN** an administrator changes a role, changes activation status, or resets a password
- **THEN** the UI asks for explicit confirmation, guards against duplicate submission, and shows success only after backend confirmation; conflicts require reloading the record before retrying.

#### Scenario: An edit encounters a recoverable failure
- **WHEN** a user enters permitted profile or account edits and submission fails in a recoverable way
- **THEN** the form retains appropriate input, explains what failed, and prevents accidental loss of unsaved changes; raw passwords are never persisted across page loads.

#### Scenario: A user edits their own profile
- **WHEN** a user opens `/profile`
- **THEN** the dashboard uses the signed-in account data, permits only supported self-edits and password changes, and provides no control to change their own role or account status.
