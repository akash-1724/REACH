# Android account shell

## Purpose

Give eligible REACH users an accessible way to sign in, manage their own account and recover from interruptions on Android.

## ADDED Requirements

### Requirement: Branded entry and restoration
The app SHALL present REACH branding at launch and select the next screen from the mobile session state. Welcome SHALL provide a working path to sign in with an existing account. The app SHALL omit public registration and password recovery.

#### Scenario: First launch
- **WHEN** the app starts without a saved session or pending logout
- **THEN** the splash leads directly to Welcome and its sign-in action opens Login; Back returns to Welcome.

#### Scenario: Returning user
- **WHEN** the app starts with a candidate session
- **THEN** it shows a neutral checking state without flashing Welcome or private data and opens the correct home only after successful validation of an eligible account.

### Requirement: Password entry
Login SHALL mask the password by default, provide an accessible visibility toggle, validate input before submission and prevent duplicate attempts. It SHALL preserve password characters exactly and use the same safe rejection for incorrect credentials, unknown usernames and disabled accounts.

#### Scenario: Invalid input and visibility
- **WHEN** a user enters an empty or invalid username or an empty or overlong password and changes password visibility
- **THEN** the value stays unchanged, the toggle announces its action, invalid fields receive labelled feedback and no invalid request is sent.

#### Scenario: Authentication rejected
- **WHEN** a user presses the keyboard submit action and the sign-in button while one validly formed attempt is pending and the service rejects it
- **THEN** only one attempt is made, the password clears and a generic sign-in error allows another attempt without revealing account status.

### Requirement: Native sign-in availability
The app SHALL offer only sign-in methods that can establish a server-validated REACH session in the app. Browser Google availability alone SHALL NOT enable an Android Google action or enrollment path.

#### Scenario: Google works only in the browser
- **WHEN** dashboard Google sign-in is enabled, disabled or unreachable and no approved native exchange exists
- **THEN** Android offers password sign-in without a Google control, browser handoff or provider dependency.

### Requirement: Account-specific home and navigation
Each eligible role home SHALL display the current server username and role, offer only granted self-service actions and provide Settings and Sign out. All visible controls SHALL work. The app SHALL omit placeholder statistics, prototype labels, role selection, account administration and operational actions.

#### Scenario: Eligible home
- **WHEN** an affected individual or authorised caregiver enters their home
- **THEN** the identity matches the server, permitted account destinations open and no reporting or household action appears even if the account has other grants.

#### Scenario: Permission missing or withdrawn
- **WHEN** a required grant is absent on navigation or the service denies an open action
- **THEN** the app withholds that action, prevents direct entry, refreshes access after a denial and never presents it as a successful change.

### Requirement: Versioned self-profile
Profile SHALL show the current user's username, display name, role, status and available timestamps. Only the display name SHALL be editable with the self-edit grant. Save SHALL submit the loaded version and display name together and use the confirmed result. Cancel SHALL discard the edit locally.

#### Scenario: Save or clear a display name
- **WHEN** a user saves a valid name or clears it and the service confirms the update
- **THEN** the confirmed value or absence persists on reload, the session remains active and the username, role and status remain read-only.

#### Scenario: Invalid or abandoned edit
- **WHEN** a name contains a control character or exceeds 100 characters after trimming, or the user cancels
- **THEN** invalid input receives corrective guidance, cancellation restores the last confirmed value and neither action submits a change.

#### Scenario: Concurrent edit
- **WHEN** the service reports a stale version
- **THEN** the user can review the draft against a reloaded profile and explicitly reapply or discard it without an automatic overwrite.

### Requirement: Change own password
The granted password screen SHALL require the current password, a different replacement of 12–128 characters and matching confirmation. It SHALL send only current and new passwords. Success SHALL require fresh sign-in; a rejected change SHALL NOT be reported as session expiry.

#### Scenario: Incorrect or mismatched input
- **WHEN** local validation fails or the service rejects the current password
- **THEN** the form explains the correction, avoids sending locally invalid input and allows another attempt while the session remains valid.

#### Scenario: Confirmed password change
- **WHEN** the account holder successfully changes their password
- **THEN** the app clears sensitive fields, returns to Login with a confirmation, blocks protected Back navigation and requires the new password; existing mobile and dashboard sessions fail their next protected request.

### Requirement: Logout and interruption recovery
Sign out SHALL require confirmation and explain any unsaved edits. The app SHALL distinguish unconfirmed logout, connection failure and an expired or revoked session. Each recovery screen SHALL offer the safe next action without exposing protected content.

#### Scenario: Cancel or confirm logout
- **WHEN** a user opens the confirmation and cancels or presses Back
- **THEN** the current screen and unsaved non-secret edits remain and no request is sent; a later confirmation starts one logout, closes protected navigation and offers only logout retry if the outcome is unknown.

#### Scenario: Connection interrupted
- **WHEN** validation times out, the server is unavailable or connectivity is lost during a protected request
- **THEN** a connection screen explains the failure and offers a safe retry that checks identity before returning to private content, without resubmitting a write.

#### Scenario: Expired or revoked access
- **WHEN** a saved session expires or the server returns unauthorized on a protected call
- **THEN** a session-ended screen offers fresh sign-in without guessing the cause, and Back, recreation and relaunch cannot reopen the previous account.

### Requirement: Appearance and accessible controls
Settings SHALL persist a device-local Light, Dark or System preference, defaulting to System. All screens and dialogs SHALL retain legible content, reachable controls, meaningful focus order, labelled states and text feedback in each theme.

#### Scenario: Theme follows the choice
- **WHEN** a user selects a theme, changes the operating system appearance, signs out and restarts
- **THEN** the chosen theme applies immediately and persists across entry and protected screens; only System follows operating system changes.

#### Scenario: Small, large and assistive layouts
- **WHEN** a user navigates with TalkBack, large text, a keyboard or rotated and resized windows
- **THEN** labels and errors remain understandable without colour, actions have at least 48 dp touch targets, and focus, inputs and actions remain reachable clear of system bars and the keyboard.
