# Tasks

Apply only to synthetic data and emulator loopback. The authentication foundation's four final-phase security tasks remain open. Use the [design](design.md) and [acceptance scenarios](specs/android-foundation/spec.md) as the implementation contract.

## 1. Native project and transport

- [x] 1.1 Scaffold `android/` with the Gradle wrapper, version catalog, native Kotlin/Compose Material 3, navigation, ViewModel/coroutine and test runners. Pin and document the compatible toolchain and emulator image; verify the project builds and a starter screen launches. Do not claim a product minimum SDK based on this test image.
- [ ] 1.2 Add debug/release environment boundaries, scoped Retrofit/OkHttp, and connectivity monitoring. Document `adb reverse`, backend bind and exact Origin settings, synthetic provisioning and how to switch between Android and dashboard runs without changing dashboard defaults. Verify loopback-only cleartext in debug, disabled cleartext in release, no identity redirects, and API-unavailable feedback when a network is reported.

## 2. Mobile identity and navigation

- [ ] 2.1 Implement login, `/me` revalidation on launch/foreground, logout and debug-only app-private no-backup cookie storage. Add JVM HTTP/state tests for exact Origin, session cookie continuity and isolation, 401 expiry/revocation, 5xx or timeout retry, successful logout and durable suppression of session restoration after unconfirmed logout; ensure no passwords are persisted.
- [ ] 2.2 Add accessible Compose sign-in, checking, retry, unsupported-role and separate affected-individual/authorised-caregiver home screens. Verify role routing and back-stack clearing with unit and Compose instrumentation tests; check text scaling, labelled controls, status semantics and failure paths. No household access or placeholder operational actions.

## 3. Room infrastructure

- [x] 3.1 Add a versioned Room database, exported schema, DAO and repository seam for synthetic non-sensitive metadata. Instrument a close/reopen test; verify local data never determines role/access and no credential, session, identity or operational records enter Room.

## 4. Integrated verification

- [ ] 4.1 Run the Android debug build, JVM tests and connected instrumentation suite. With disposable PostgreSQL and the real loopback FastAPI service, verify both role homes and an unsupported role, process-restart revalidation, offline and unavailable API recovery, successful logout and rejection of the old session. Check the host listener remains loopback-only and run strict OpenSpec validation. Record commands, target image, test counts and limits in the README; keep all deferred security tasks unchecked.

The [shared Android checkpoint](../../../docs/android-development.md#verification-checkpoint--2026-12-30) records the first successful build, device launch and metadata database reopen. The remaining foundation acceptance checks stay open.
