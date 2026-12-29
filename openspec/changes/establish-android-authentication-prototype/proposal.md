# Proposal

## Why

Android Studio is installed, but REACH has no Android project or configured emulator. The existing service already supports account access and self-service, so the team can verify a native sign-in journey before building emergency reporting or offline delivery.

## What Changes

- Resume the [Android foundation](../establish-android-foundation/tasks.md) as the first milestone on a parallel Android track. Use its one Gradle project, loopback transport, session lifecycle, two role routes, connectivity states and Room boundary. Verify its six tasks separately.
- Extend that app with a branded splash and welcome, validated password login, real account details, display-name editing, password change, Light/Dark/System settings, logout confirmation and recoverable connection and session errors.
- Protect the resumable session with Android Keystore-backed encryption. Keep authentication online, use the existing FastAPI cookie contract and leave dashboard protections intact.
- Keep Google sign-in hidden on Android while the only available integration completes in the browser. Require a reviewed native contract and end-to-end evidence before exposing it. Keep password sign-in available.
- Verify the app with Gradle, ADB, Compose tests, emulator screenshots and a disposable synthetic backend. Check the existing dashboard and service for regressions.
- Keep the [PC roadmap](../reach-ui-expansion/design.md) in order. Defer public enrollment and recovery, SOS, household access, offline authorization and forwarding, Nearby Connections, AI, coordination, shelter operations and deployment hardening.

## Capabilities

### New Capabilities

- `android-account-shell`: The entry, self-service, appearance and recovery experience for eligible mobile users.
- `android-session-protection`: Native secret storage, endpoint isolation and safe handling of interrupted or superseded account operations.

### Modified Capabilities

None. The [foundation delta](../establish-android-foundation/specs/android-foundation/spec.md) is still in flight. These additions depend on it without redefining its requirements. Existing account, browser and Google contracts remain unchanged.

## Impact

After approval, implementation uses `android/`, emulator tooling and setup and verification documentation. No backend migration, new authentication endpoint, dashboard change or direct database connection is required. Only synthetic accounts and a loopback service are in scope. The [design](design.md) records the machine inventory, compatibility checks, API contract and acceptance limits. Planning alone completes no Android implementation task.
