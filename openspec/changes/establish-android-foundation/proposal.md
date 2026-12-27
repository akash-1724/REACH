# Proposal

## Why

REACH has a verified loopback identity service and a web dashboard but no native Android app in this checkout. Establish a small mobile baseline that can reuse the identity API and later support emergency reporting through interrupted connectivity.

## What Changes

- Scaffold a native Kotlin and Jetpack Compose app with accessible sign-in, separate affected-individual and authorised-caregiver home routes, and sign-out.
- Reuse existing FastAPI login, current-user and logout endpoints. Restore a session only after server validation and keep authenticated content unavailable while identity cannot be verified.
- Add Room, repository boundaries, API infrastructure and connectivity monitoring with explicit loading, offline, service-unavailable and retry states.
- Provide a synthetic-data-only emulator setup through host loopback, plus unit and instrumentation verification.
- Do not add SOS submission, Nearby Connections, AI classification, duplicate detection, rescue allocation, operational caregiver authorization, or offline authorization. Keep release security and encryption work deferred. Do not change dashboard behavior or widen the backend listener.

## Capabilities

### New Capabilities

- `android-foundation`: Native mobile identity, role-aware navigation, loopback networking and local persistence infrastructure.

### Modified Capabilities

None. Mobile consumes the existing identity contract without changing it. The verified functional portion of `establish-authentication-foundation` is sufficient; its final security phase remains open. This proposal does not depend on archiving `add-user-role-management`.

## Impact

Adds a standalone `android/` project, tests and developer setup documentation. Sources: REACH SRS v2.1 §§2.3–2.4, 4.16 and Appendix C; SDD §§1.1, 1.17 and §2; REACH Technology Stack, pp. 1–2. The two mobile roles and current server validation contribute to REACH-REQ-76 but do not establish operational record scope. REACH-REQ-77–80 and all reporting, offline transport and coordination requirements remain intact and are not satisfied by this foundation. Room infrastructure does not establish REACH-REQ-79 offline access.
