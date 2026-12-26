# User and Role Management Delta

## Purpose

Let REACH administrators manage accounts and roles while signed-in users maintain their own profiles. Keep account authority separate from operational assignments and record permissions.

## ADDED Requirements

### Requirement: Administrator account directory
The service SHALL let authorized administrators browse and view accounts with server-side username/display-name search, role and status filters, deterministic sorting, and bounded pagination. Directory and detail responses SHALL show account identity, role, status and creation/modification timestamps without credentials or session material.

#### Scenario: Search with filters and sort across pages
- **GIVEN** an administrator and matching accounts with a shared display name
- **WHEN** the administrator searches case-insensitively by username or display name, filters by role and status, and pages through a selected sort order
- **THEN** only matching records appear in a stable order with page information, and opening one shows its account details and timestamps.

#### Scenario: Legacy account timestamps are not fabricated
- **GIVEN** an account that predates timestamp tracking
- **WHEN** it is displayed before any tracked change
- **THEN** its unknown timestamps are shown as unavailable rather than as the migration date; the first tracked change sets its modification timestamp.

### Requirement: Managed account creation and profile editing
An authorized administrator SHALL be able to create an account with a valid canonical username, chosen REACH role, initial password and optional display name, and update an existing account’s display name. Account creation SHALL set both timestamps; successful changes SHALL update modification time without changing account identity or creation time.

#### Scenario: Create a provisioned account
- **GIVEN** an administrator and valid account details
- **WHEN** the administrator creates the account
- **THEN** it starts active, appears in the directory without material exposing its password, and can sign in with its assigned grants.

#### Scenario: Canonically duplicate username
- **GIVEN** an existing username
- **WHEN** an administrator attempts creation with the same username in different case or with surrounding whitespace
- **THEN** the service returns a conflict and does not create or modify an account.

#### Scenario: Edit another user's profile
- **GIVEN** an administrator viewing a user with a current account version
- **WHEN** the administrator changes or clears the user's display name
- **THEN** the display name and modification timestamp update without changing the username, role, status, creation timestamp or active sessions.

### Requirement: Role and account status changes
Only authorized administrators SHALL assign or change a user’s single role and activate or deactivate accounts. The seven REACH SRS roles SHALL be the complete vocabulary for this slice. A role SHALL NOT grant caregiver authorizations, verified rescue capabilities, team memberships, shelter assignments or access to operational records.

#### Scenario: Change an authorized role
- **GIVEN** an administrator and another active user with existing sessions
- **WHEN** the administrator assigns a different authorized role
- **THEN** the role and version update, old sessions fail on their next protected request, and fresh sign-in receives only the new role's grants.

#### Scenario: Reject an unknown role
- **GIVEN** an administrator editing an account
- **WHEN** the request submits a role outside affected individual, authorised caregiver, rescue team, volunteer, shelter manager, disaster coordinator and administrator
- **THEN** the service rejects the input without changing account data or sessions.

#### Scenario: Deactivation and reactivation
- **GIVEN** an active account with a valid session
- **WHEN** an administrator deactivates it and later reactivates it
- **THEN** deactivation rejects existing sessions and new sign-ins; reactivation permits fresh sign-in but never restores revoked sessions.

### Requirement: Preserve administrator authority
The browser management API SHALL prevent self-changes to role or status. The backend SHALL preserve at least one active administrator after initial bootstrap even when dashboard and CLI security changes occur concurrently.

#### Scenario: Reject self-demotion and self-deactivation
- **GIVEN** an administrator with an active session
- **WHEN** that administrator submits their own UUID to a role or status mutation
- **THEN** the service rejects the change without modifying the account.

#### Scenario: Concurrent actions cannot remove the last administrator
- **GIVEN** multiple active administrators and overlapping otherwise valid role or status changes that would leave none active
- **WHEN** the operations contend
- **THEN** requests with stale or insufficient authority or a last-administrator conflict do not mutate the target, and at least one active administrator remains.

### Requirement: Administrator password reset
An authorized administrator SHALL be able to replace another user's password with a different password using the existing password policy. A reset SHALL leave role and status unchanged and atomically revoke the target's sessions. The replacement SHALL NOT appear in responses or logs; public recovery delivery is not provided.

#### Scenario: Reset an active user's password
- **GIVEN** an administrator and an active target account with valid sessions
- **WHEN** the administrator confirms a valid replacement password
- **THEN** the old password and sessions fail, the replacement permits fresh sign-in, and the API does not echo the replacement or password hash.

#### Scenario: Reset does not activate an account
- **GIVEN** an administrator resetting another user's disabled account
- **WHEN** a valid password reset succeeds
- **THEN** the account still cannot sign in until explicitly reactivated.

### Requirement: Self-service profile and password change
An active signed-in user SHALL be able to view their own username, display name, role, status and timestamps, and edit only their display name. The profile SHALL use the existing current-password verification and password-change flow, including session revocation and reauthentication after success.

#### Scenario: Update own permitted details
- **GIVEN** a signed-in user
- **WHEN** they save a valid display name on their profile
- **THEN** the change appears on reload, their current session stays valid, and their role and status are unchanged.

#### Scenario: Reject privilege fields in self-service requests
- **GIVEN** a signed-in user, including an administrator
- **WHEN** they send a self-profile update containing a role, status, username or another protected field
- **THEN** the request fails without changing any field.

#### Scenario: Change own password
- **GIVEN** a signed-in user with the correct current password
- **WHEN** they submit a valid new password through their profile
- **THEN** all their existing sessions are revoked and the dashboard prompts them to sign in again.

### Requirement: Account management API authorization
The service SHALL deny account directory and management actions unless the request has the current grant required for the action. Browser mutations SHALL require the configured Origin. Valid account update requests SHALL reject stale versions without overwriting a concurrent change; errors SHALL use safe versioned API responses.

#### Scenario: Direct requests without sufficient authority
- **GIVEN** a signed-out browser or a signed-in user without the required administrator grant
- **WHEN** it requests an administrator list, detail or mutation endpoint directly
- **THEN** the service returns 401 or 403 respectively and exposes no protected account data or changes.

#### Scenario: Unapproved browser Origin
- **GIVEN** an authorized administrator and an otherwise valid mutation from an unapproved Origin
- **WHEN** the request reaches the API
- **THEN** it receives 403 and does not change the account.

#### Scenario: Stale account edit
- **GIVEN** an administrator opened a record before a different caller modified it
- **WHEN** the administrator submits the earlier version
- **THEN** the service returns a conflict without overwriting it, and the dashboard offers to reload the current record.

### Requirement: Permission-aware dashboard and feedback
The dashboard SHALL provide an authenticated layout with sidebar navigation, header, user menu and logout. Navigation SHALL reflect server grants and expose only working pages. Account workflows SHALL provide loading, empty, success and error feedback and explicit confirmation for role, status and password-reset changes.

#### Scenario: Administrator and ordinary user navigation
- **GIVEN** a valid administrator session and a separate valid non-administrator session
- **WHEN** each opens the dashboard and attempts the account directory deep link
- **THEN** both have profile and logout controls; only the administrator sees and can use the Users page, and neither sees operational placeholders.

#### Scenario: Confirm or cancel a consequential change
- **GIVEN** an administrator on a user detail page
- **WHEN** they initiate a role change, status change or reset
- **THEN** the dialog identifies the target and action, cancel sends no mutation, and confirm shows pending state followed by success or a safe actionable error.

#### Scenario: Directory is empty or unavailable
- **GIVEN** an administrator browsing the directory
- **WHEN** a filter has no matches or a request fails
- **THEN** the dashboard distinguishes the empty state from an error, allows resetting filters or retrying as appropriate, and does not present stale data as current.
