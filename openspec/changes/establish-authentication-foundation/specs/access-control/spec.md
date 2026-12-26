# Access Control Delta

## Purpose

Restrict REACH account administration and enforce current identity permissions at the service boundary before operational workflows are added.

Delivery note: account provisioning, server-side identity RBAC and dashboard integration are functional-milestone requirements verified with synthetic accounts and data on loopback. This delta uses the role vocabulary in REACH SRS v2.1 §2.3 and implements only the identity subset of REACH-REQ-76. Record scope and access to sensitive household and operational data remain future requirements (SRS §4.16; SDD §1.17).

## ADDED Requirements

### Requirement: Stable account identities

The service SHALL assign each account an immutable UUID, persist active or disabled state, and enforce normalized username uniqueness in the database.

#### Scenario: Duplicate username rejected

- **GIVEN** an account with an existing username
- **WHEN** provisioning requests try to reuse its name with differences in case or surrounding whitespace
- **THEN** duplicates are rejected and the original UUID and account state remain unchanged.

### Requirement: Restricted account management

A restricted operator command SHALL create the initial administrator once, provision accounts, assign permitted roles, and disable accounts. It SHALL require authorized operator access, use no default credentials, and expose no public bootstrap, registration, or role-assignment capability.

#### Scenario: Initial administrator cannot be overwritten

- **GIVEN** a fresh deployment and an authorized operator with explicitly supplied credentials
- **WHEN** the operator runs bootstrap twice
- **THEN** only the first invocation creates an administrator and the second makes no account changes.

#### Scenario: Public request cannot self-assign a role

- **GIVEN** an unauthenticated requester or a non-administrator
- **WHEN** they attempt to provision an account or self-assign a privileged role through the public or self-service API
- **THEN** no account or role assignment changes.

### Requirement: REACH roles and live permission checks

For REACH-REQ-76, the service SHALL recognize affected individual, authorised caregiver, rescue team, volunteer, shelter manager, disaster coordinator, and administrator roles. It SHALL deny protected requests unless current server-side policy grants the requested action, return 401 without a valid session and 403 without sufficient permission, and SHALL NOT grant access to operational data in this change.

#### Scenario: Unsupported role

- **GIVEN** an authorized operator and an existing account
- **WHEN** the operator attempts to assign an unrecognized role
- **THEN** the command rejects it without changing the account.

#### Scenario: Unauthenticated API request

- **GIVEN** a client without a valid session
- **WHEN** it calls a protected API endpoint directly
- **THEN** the API returns 401 and no protected data.

#### Scenario: Insufficient permissions

- **GIVEN** a signed-in volunteer with no administrator grant
- **WHEN** they directly call the protected administrator-only read endpoint
- **THEN** the service returns 403 without disclosing protected data.

#### Scenario: Demotion revokes administrator access

- **GIVEN** a signed-in administrator who is not the last active administrator
- **WHEN** an authorized operator changes the account to volunteer
- **THEN** the old session receives 401, and a fresh sign-in has only volunteer grants and receives 403 on the administrator-only endpoint.

#### Scenario: Granted administrator permission

- **GIVEN** a signed-in administrator with the required current grant
- **WHEN** they call the administrator-only endpoint
- **THEN** the API returns an authorized response.

### Requirement: Protected dashboard and permission display

The dashboard SHALL provide a responsive REACH-branded sign-in with username and password validation, password visibility, loading, and error states. Protected browser routes SHALL redirect unauthenticated visitors to sign-in. Successful login SHALL open a minimal dashboard displaying server-confirmed identity and permissions and an actionable logout control.

#### Scenario: Direct access to protected route

- **GIVEN** a browser without a valid session
- **WHEN** it opens a protected dashboard URL
- **THEN** it redirects to sign-in without rendering protected content.

#### Scenario: Signed-in dashboard reflects server grants

- **GIVEN** a volunteer with valid credentials
- **WHEN** they sign in through the dashboard
- **THEN** the dashboard displays their identity, current grants and logout action, without administrator-only controls or a preview role switcher.

#### Scenario: Sign-in form handles validation and pending state

- **GIVEN** the REACH sign-in form is open
- **WHEN** the user submits a required field empty, corrects it, toggles password visibility, and submits valid input
- **THEN** field errors are announced, toggling visibility does not submit the form, and duplicate submissions are prevented while the request is pending.
