# Design

## Context

`http/auth.py` issues the browser cookie and exposes `/me`. `identity/sessions.py` stores token digests and checks live account status; `identity/permissions.py` derives grants from the account role. Coordinator record access also requires database scope membership. `dashboard/src/reach/sign-in.tsx` already submits local credentials. See [proposal.md](proposal.md) for scope and the [delta](specs/google-sign-in/spec.md) for observable behavior.

## Goals / Non-Goals

**Goals:** Extend the browser sign-in entry point and reuse the existing account authorization, expiry, revocation and cookie behavior for both login methods.

**Non-Goals:** Android, Google API access, self-service registration, role mapping from Google, or enabling production access before REACH's existing security gates are satisfied.

## Decisions

1. **Use server-side Google OpenID Connect.** Use the authorization-code flow with PKCE through an established OIDC client. Request only `openid email`. Configure Google's exact registered callback URI on the same browser origin. Validate signature and issuer, audience, expiry and nonce through the library, and require a verified address at enrollment. Do not retain Google access, ID or refresh tokens. Send only the existing REACH session cookie on successful sign-in. Do not use browser-supplied profile data as proof of identity.
2. **Separate login from enrollment.** A host-restricted command extends the existing operator workflow with a per-account approval for an exact verified address and an expiry. The owner explicitly starts enrollment from a signed-in REACH session and confirms their REACH password. Bind enrollment to that active session and account; reject it if either changes. Persist the Google issuer and stable subject under a uniqueness constraint; each REACH account can have at most one active Google link. Future sign-ins match the stable identity only. Replacing a link requires a fresh approval and enrollment; a matching address alone cannot take over a link.
3. **Bind each attempt to the initiating browser.** Use a short-lived server-side attempt with a one-time state, nonce and verifier and an expiring, host-only browser binding. Require the existing Origin check on start operations. For the provider redirect callback, validate state and browser binding, distinguish login from enrollment, and consume the attempt atomically before external token exchange. Perform provider I/O outside account locks; recheck account and current link or approval inside the transaction before committing. Only redirect to fixed internal routes and keep provider parameters out of logs.
4. **Keep roles, scopes and revocation local.** Reuse session issuance behind both sign-in methods. Follow existing account-first locking, and make link changes and affected session revocations atomic. Store an operator record of approve, cancel, link and revoke events with actor, target, outcome and time; do not log personal addresses or provider secrets. Role changes and deactivation retain existing revocation rules.
5. **Keep enablement explicit and local.** Expose only availability to the dashboard. Store provider configuration outside Git and start with the feature disabled. Tests use a controlled OIDC fixture with synthetic users. A real Google loopback smoke test requires a privately configured Google OAuth client, exact callback registration and approved Google test users. Provider access approval does not provision a REACH account or grant a role.

## Risks / Trade-offs

- Provider outage or cancellation → show generic recovery guidance and keep password sign-in available.
- Email change or reassignment → use the address only at explicit enrollment; never discover or reassign links by email at login.
- Concurrent enrollment or revocation → use unique constraints and transaction checks; test that conflicting or stale attempts cannot issue sessions.
- Test accounts are not role assignments → verify all seven roles with synthetic fixtures. The nominated coordinator is intended for the existing coordinator account, the main address is a proposed administrator, and the other addresses require explicit role choices before enrollment.

## Migration Plan

Apply additive migrations for approvals, links, attempts and operator events. Preserve existing accounts and sessions. Verify password sign-in with Google disabled, then register the loopback OAuth client, privately approve intended accounts, and test enrollment one at a time. Disable the feature to stop new Google sign-ins; for a rollback requiring loss of Google access, revoke the links and affected sessions before removing the configuration. Keep evidence and avoid schema downgrade outside a disposable database.
