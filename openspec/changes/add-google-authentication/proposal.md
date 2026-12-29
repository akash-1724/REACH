# Proposal

## Why

REACH staff and other provisioned users sign in with a local password today. Offer Google sign-in as a second option while retaining REACH control over account approval, roles, scopes and session revocation.

## What Changes

- Add **Continue with Google** to the web sign-in page when Google is configured.
- Allow sign-in only for active REACH accounts explicitly linked to a Google identity. Support all seven existing roles: affected individual, authorised caregiver, rescue team, volunteer, shelter manager, disaster coordinator and administrator.
- Keep current username/password sign-in, account IDs, role assignments and record scopes. Do not create accounts or infer roles from an address or domain.
- Provide operator approval and revocation of Google links. Keep real addresses and provider credentials outside the repository, and verify the feature on loopback with synthetic fixtures by default.

## Capabilities

### New Capabilities

- `google-sign-in`: Approved Google identities can authenticate into existing REACH accounts and receive the same revocable browser sessions as password users.

### Modified Capabilities

None. The active `establish-authentication-foundation` change still governs password authentication and session behavior.

## Impact

FastAPI authentication endpoints and settings, PostgreSQL identity persistence and migrations, operator account management, the React sign-in page, Google OAuth client setup and verification. No Android sign-in, production exposure or change to coordinator permissions is included.
