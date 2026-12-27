# Android Foundation Delta

## Purpose

Provide a native REACH mobile shell with role-aware identity, explicit connectivity states, and a local storage foundation for later offline workflows.

## ADDED Requirements

### Requirement: Mobile session lifecycle
The Android app SHALL use the current REACH identity service for login, session validation and logout. It SHALL NOT display signed-in content until the server confirms current identity. It SHALL distinguish invalid credentials, expired or revoked sessions, and a service failure. It SHALL NOT retain passwords.

#### Scenario: Sign in and restore an active session
- **GIVEN** an eligible synthetic account and a reachable backend
- **WHEN** the user signs in and subsequently restarts the app
- **THEN** the app uses the existing session to request current identity before opening the role home, without asking for the password again.

#### Scenario: Invalid credentials or stale session
- **GIVEN** a reachable backend
- **WHEN** login is rejected or current-user validation returns unauthorized
- **THEN** the app stays on or returns to sign-in, clears any rejected session and uses safe feedback without rendering signed-in content.

#### Scenario: Logout revokes the session
- **GIVEN** a signed-in user and a reachable backend
- **WHEN** logout succeeds
- **THEN** the app clears local session state, returns to sign-in with no protected back navigation, and the previous session no longer authenticates to the backend.

#### Scenario: Logout cannot be confirmed
- **GIVEN** a user with a locally stored session and an unreachable identity service
- **WHEN** the user attempts to sign out
- **THEN** the app hides signed-in content, offers retry and does not claim the server revoked the session. While sign-out is pending it does not restore signed-in navigation, even after restart.

### Requirement: Distinct mobile role routes
The app SHALL route affected individuals and authorised caregivers to distinct home screens based on the server-confirmed role. All other roles SHALL be told they are not supported by this mobile slice without receiving an eligible role's navigation. A caregiver role SHALL NOT imply authority over any household.

#### Scenario: Supported and unsupported roles
- **GIVEN** synthetic identities with the affected individual, authorised caregiver or administrator role
- **WHEN** each signs in
- **THEN** only the first two enter their respective home screens, and the administrator sees an unsupported-role screen with a way to sign out. No home exposes reporting or operational data controls.

### Requirement: Connectivity and accessible feedback
The app SHALL offer distinguishable checking, offline, service-unavailable and retry states. Network availability alone SHALL NOT establish service reachability or authorization. Sign-in, home, error and retry controls SHALL support screen-reader labels, readable contrast and text scaling, and communicate status without relying on color.

#### Scenario: Offline launch and recovery
- **GIVEN** a previously signed-in user launching without backend connectivity
- **WHEN** the app cannot verify current identity
- **THEN** it shows unavailable or offline status without protected content; after connectivity is restored and identity is confirmed on retry, the proper home becomes available.

#### Scenario: Connected device with unavailable API
- **GIVEN** the device reports a network but the API times out or returns a service error
- **WHEN** the user signs in or the app verifies identity
- **THEN** the app shows service-unavailable feedback and retry, not invalid credentials or a successful sign-in.

### Requirement: Loopback emulator setup
The app SHALL support synthetic integration with the host backend without exposing it to the LAN. Cleartext connections SHALL be permitted only for the debug emulator loopback endpoint and SHALL NOT be available in release builds.

#### Scenario: Emulator connects without LAN exposure
- **GIVEN** the host backend is bound to loopback and the documented emulator forwarding step is active
- **WHEN** the debug app checks the API and signs in
- **THEN** both calls succeed through the tunnel, the backend listener remains loopback-only, and a release build does not allow the debug cleartext route.

### Requirement: Local persistence boundary
The app SHALL provide a local database with versioned schemas and a repository boundary that can be exercised with synthetic non-sensitive records. It SHALL NOT cache credentials, session tokens, permissions, household records or operational data in that database, or treat it as an authorization source.

#### Scenario: Local database survives a reopen without granting access
- **GIVEN** a synthetic non-sensitive fixture saved through the repository on an emulator
- **WHEN** the database is closed and reopened while the service is unreachable
- **THEN** the repository can read the fixture and the app still does not grant access to authenticated screens without verified identity.
