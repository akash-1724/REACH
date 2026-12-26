# Authentication Delta

## Purpose

Authenticate REACH dashboard users and manage revocable browser sessions without exposing credentials or session secrets.

Delivery note: the loopback-only synthetic-data milestone verifies password authentication, digest-backed sessions, expiry, logout, revocation, password changes, and exact Origin checks. Shared throttling, CSRF tokens, durable identity audit, and HTTPS acceptance scenarios remain mandatory in the final security phase; Origin checks alone do not satisfy the full CSRF requirement.

## ADDED Requirements

### Requirement: Password authentication

The service SHALL verify passwords against Argon2id hashes for active accounts. Unknown usernames, incorrect passwords, and disabled accounts SHALL receive the same generic 401 and no new session.

#### Scenario: Successful login

- **GIVEN** an active account and the configured browser Origin
- **WHEN** its correct username and password are submitted (with a valid CSRF token within the attempt limit once final-phase controls are enabled)
- **THEN** the response succeeds and sets a fresh session cookie.

#### Scenario: Invalid credentials

- **GIVEN** two login attempts from the configured browser Origin (with valid CSRF tokens within the attempt limit once final-phase controls are enabled)
- **WHEN** one uses an unknown username and the other uses a known username with a wrong password
- **THEN** both receive the same generic 401 and neither creates a session.

#### Scenario: Disabled account

- **GIVEN** a disabled account and the configured browser Origin
- **WHEN** its correct credentials are submitted (with a valid CSRF token within the attempt limit once final-phase controls are enabled)
- **THEN** the request receives the same generic 401 as incorrect credentials and creates no session.

### Requirement: Login rate limiting

The service SHALL enforce configurable login attempt budgets by normalized username and by source across API instances, regardless of account existence.

#### Scenario: Login budget exhausted in the final phase

- **GIVEN** a valid CSRF request and an exhausted budget for the submitted username or request source
- **WHEN** the client makes another login attempt before the budget resets
- **THEN** the response is 429 with a retry delay, and no session is created.

### Requirement: Browser session issuance and restoration

The service SHALL issue cryptographically random opaque tokens, keep only token digests server-side, and send tokens only in host-only HttpOnly SameSite cookies with Secure on HTTPS. The current-user endpoint SHALL return the current identity and grants without returning the token in a response body.

#### Scenario: Loopback session cookie and digest

- **GIVEN** opt-in insecure development mode, a loopback browser and a successful login
- **WHEN** the response and persisted session are examined
- **THEN** the session uses a separate host-only HttpOnly SameSite development cookie and only its token digest is persisted.

#### Scenario: Secure session cookie and digest over final-phase HTTPS

- **GIVEN** a successful HTTPS login
- **WHEN** the response and persisted session are examined
- **THEN** the token is sent only in a host-only Secure, HttpOnly, SameSite cookie and its digest, not its raw value, is stored.

#### Scenario: Session restored after refresh

- **GIVEN** a signed-in browser with a valid session
- **WHEN** the user refreshes the protected dashboard
- **THEN** the dashboard retrieves current user information and permissions from the API and stays signed in without collecting credentials again.

### Requirement: Session expiration

The service SHALL enforce configurable idle and absolute deadlines on each protected request. Authenticated activity SHALL extend the idle deadline only, bounded by the absolute deadline.

#### Scenario: Idle expiry

- **GIVEN** a valid session that has been inactive until its idle deadline
- **WHEN** it is presented to a protected endpoint
- **THEN** the API returns 401.

#### Scenario: Absolute expiry

- **GIVEN** a session kept active up to its absolute deadline
- **WHEN** it is presented to a protected endpoint at or after that deadline
- **THEN** the API returns 401 regardless of recent activity.

### Requirement: Session revocation and password changes

Successful logout SHALL revoke the current session and clear its cookie. Account deactivation, password change, and permission changes SHALL revoke all affected sessions in the same transaction as the mutation. A user password change SHALL verify the current password before storing the replacement as an Argon2id hash.

#### Scenario: Logout rejects the old token

- **GIVEN** a valid session and the configured browser Origin
- **WHEN** the user logs out (with a valid CSRF token once final-phase controls are enabled) and the old cookie is subsequently presented to a protected endpoint
- **THEN** the logout clears the cookie and the old session receives 401.

#### Scenario: Role change revokes sessions

- **GIVEN** an active account signed in on two browsers
- **WHEN** an authorized operator changes its role
- **THEN** both old sessions receive 401 on protected requests and a fresh login returns only the current role's grants.

#### Scenario: Password change revokes sessions

- **GIVEN** an active account signed in on two browsers
- **WHEN** the user submits the correct current password and a valid new password from the configured browser Origin (with a valid CSRF token once final-phase controls are enabled)
- **THEN** both old sessions receive 401, the old password is rejected, and the new password permits sign-in.

#### Scenario: Deactivation revokes sessions

- **GIVEN** an active account with an open session
- **WHEN** an authorized operator deactivates it
- **THEN** the session receives 401 on the next protected request and login is rejected while the account remains disabled.

### Requirement: Browser mutation protection

The service SHALL require the explicitly allowed browser Origin for state-changing browser requests, including login before authentication, logout and password change. The final phase SHALL additionally require valid CSRF tokens for all of those requests; Origin checks alone are not sufficient for deployment.

#### Scenario: Missing or invalid CSRF token in the final phase

- **GIVEN** a signed-in browser at the allowed origin
- **WHEN** it submits a password change without a valid CSRF token
- **THEN** the API returns 403 without changing the password or revoking sessions.

#### Scenario: Untrusted login origin

- **GIVEN** a login with otherwise valid credentials (and a valid CSRF token once final-phase controls are enabled)
- **WHEN** it is submitted from an unapproved browser origin
- **THEN** the API returns 403 and issues no session.

### Requirement: Identity audit history

In the final phase, for the identity subset of REACH-REQ-78, the service SHALL record successful and failed login attempts, logout, password changes, provisioning, role changes, and deactivation. Each record SHALL include an event ID, timestamp, action, outcome, actor and target identifiers when known, and account version for versioned account mutations. Audit and operational logs SHALL exclude credentials, password hashes, raw session tokens, and CSRF secrets.

#### Scenario: Confidential login auditing

- **GIVEN** the identity store is healthy
- **WHEN** successful, invalid-credential, disabled-account, and throttled login attempts occur
- **THEN** audit records distinguish success, failure, and throttling without exposing submitted credentials or raw session secrets in any log.

#### Scenario: Account lifecycle events are attributable

- **GIVEN** an authorized operator and an account holder
- **WHEN** provisioning, role change, password change, logout, and account deactivation succeed
- **THEN** each event can be identified by its unique ID, timestamp, action, actor, target, and outcome, and account mutations contain the resulting account version.
