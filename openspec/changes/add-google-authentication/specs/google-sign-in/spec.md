# Google sign-in

## Purpose

Let approved Google identities sign in to existing REACH accounts without changing the roles or record scopes enforced by REACH.

## ADDED Requirements

### Requirement: Explicit Google account linking

REACH SHALL require an authorised operator to approve a Google link for an existing REACH account. Enrollment SHALL require an authenticated owner of that REACH account and a verified Google address matching the approval. Each completed link SHALL identify one account by Google's stable subject, with no automatic account creation or role assignment.

#### Scenario: Approved account completes enrollment
- **WHEN** the intended account owner completes enrollment with the approved verified Google address
- **THEN** REACH links that Google identity to the existing account and consumes the approval.

#### Scenario: Enrollment targets the wrong account
- **WHEN** the Google identity is linked elsewhere, the REACH account does not match the approval, or the verified address differs
- **THEN** enrollment is rejected without changing any link, role or scope.

### Requirement: Existing REACH sessions and authorization

Successful Google sign-in SHALL create a fresh REACH browser session only for a current link to an active account. REACH SHALL use its own account record for role and scope checks across all seven roles and SHALL preserve username/password sign-in.

#### Scenario: Linked active account signs in
- **WHEN** an active user completes Google sign-in with their linked identity
- **THEN** the same account ID, current role and record access apply as they would for a new password session.

#### Scenario: Account is not eligible
- **WHEN** a user presents an unlinked identity or an identity linked to a disabled account
- **THEN** REACH issues no session and gives generic recovery guidance without revealing account or link status.

### Requirement: Secure Google sign-in flow

REACH SHALL validate the provider response and require a short-lived, single-use sign-in or enrollment attempt bound to the originating browser and operation. REACH SHALL exclude credentials, provider tokens, authorization codes and personal addresses from public logs and tracked configuration.

#### Scenario: Callback is invalid or replayed
- **WHEN** a callback has invalid provider claims, missing or expired browser binding, or reuses an attempt
- **THEN** it does not create or replace a session or complete an account link.

### Requirement: Operator revocation and recovery

An authorised operator SHALL be able to cancel a pending approval or revoke a completed link. Revoking a link SHALL invalidate existing sessions for the linked REACH account and prevent subsequent Google sign-in through that link while leaving password authentication available.

#### Scenario: A link is revoked while in use
- **WHEN** the operator revokes an active Google link
- **THEN** existing sessions no longer grant protected access, and a fresh password sign-in still works for the active account.

### Requirement: Optional Google sign-in

The dashboard SHALL offer Google sign-in only when explicitly enabled and ready. Cancellation, provider errors and disabled configuration SHALL leave the password sign-in form usable and SHALL NOT create a local session.

#### Scenario: Google sign-in cannot finish
- **WHEN** the provider is unavailable or the user cancels the flow
- **THEN** the dashboard returns to sign-in with actionable, non-sensitive guidance and offers password sign-in.

#### Scenario: Google is disabled
- **WHEN** the feature is disabled or configuration is incomplete
- **THEN** the dashboard does not offer Google sign-in and attempts to start it cannot create a session.
