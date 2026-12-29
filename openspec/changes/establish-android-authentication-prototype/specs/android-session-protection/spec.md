# Android session protection

## Purpose

Protect the REACH session across Android process restarts and prevent stale or misdirected account requests from restoring access.

## ADDED Requirements

### Requirement: Protected session persistence
The app SHALL encrypt the resumable session using Android-backed key protection, keep keys separate from app data and exclude session state from backup and transfer. It SHALL keep passwords transient and exclude secrets from saved UI state, logs, diagnostics and verification artifacts. Unreadable or missing protected state SHALL fail closed.

#### Scenario: Process restart with intact storage
- **WHEN** a signed-in app is stopped and relaunched
- **THEN** only the protected session and its necessary metadata can resume identity validation; no plaintext cookie, password, account profile or grant list is recovered from persistent app data.

#### Scenario: Storage or key failure
- **WHEN** session data is corrupt, copied to another installation, cannot be securely saved or its key is unavailable
- **THEN** the app blocks restoration, reports a safe recovery action and never falls back to plaintext or claims remote revocation.

#### Scenario: Sensitive input leaves the screen
- **WHEN** a password form is backgrounded, dismissed or recreated
- **THEN** passwords are cleared and masked on return and no secret appears in saved state, task previews, logs or captured evidence.

### Requirement: Isolated identity transport
The app SHALL confine credentials, session cookies and mutation Origin to the configured REACH destination. It SHALL respect cookie validity, send the configured exact Origin once on each mutation and reject identity redirects. It SHALL NOT require changes to browser Origin, cookie or Google protections.

#### Scenario: Separate local clients
- **WHEN** Android and the dashboard use the same service with its configured Origin
- **THEN** each client has its own session, successful Android login, profile edit, password change and logout use the approved Origin, and missing or mismatched mutation Origins still fail.

#### Scenario: Redirect or endpoint change
- **WHEN** the service redirects, the destination changes host, scheme or port, or a cookie fails its scope or lifetime checks
- **THEN** the redirected request is not followed, the old secret is never sent to another destination and an ineligible cookie cannot restore access.

### Requirement: Current account owns all responses
The app SHALL accept identity, profile, cookie and navigation changes only from the current account operation. It SHALL hide protected content while validating foreground access. Logout intent SHALL take precedence over restoration, including after process death.

#### Scenario: Late response
- **WHEN** an earlier validation, profile fetch or sign-in response arrives after cancellation, logout or a newer sign-in
- **THEN** it cannot restore a cookie, repopulate a form, grant access or change the current account's navigation.

#### Scenario: Activity resumes with changed access
- **WHEN** a protected activity resumes after account deactivation, role change or revocation elsewhere
- **THEN** the saved navigation state cannot reveal the old account before validation and the rejected session leads to session-ended recovery.

#### Scenario: Interrupted logout across restart
- **WHEN** logout has been confirmed locally and the process stops before the service confirms its outcome
- **THEN** relaunch suppresses automatic sign-in and permits only revocation retry for that session until the service confirms logout or rejects the session, after which local session data clears.

### Requirement: Uncertain account writes
The app SHALL distinguish a lost response from an explicit rejection. It SHALL NOT automatically resend credentials or edits after interruption, reconnect, rotation or restart. It SHALL reconcile uncertain changes with the service before offering a new write.

#### Scenario: Profile save response lost
- **WHEN** connectivity returns after a profile save times out
- **THEN** retry validates the user and fetches the current profile and version before allowing a deliberate edit, without claiming the prior save succeeded or failed.

#### Scenario: Password change response lost
- **WHEN** the connection fails after the user submits a password change
- **THEN** the app clears the password fields, explains that the outcome is unknown and checks the session on retry; a rejected session requires fresh login and a valid session permits a new explicit attempt.
