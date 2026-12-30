# Tasks

Begin only after review and explicit approval to apply. Use the [design](design.md), [account shell](specs/android-account-shell/spec.md) and [session protection](specs/android-session-protection/spec.md). Coordinate with the [existing foundation checklist](../establish-android-foundation/tasks.md); link shared work and evidence instead of building a second app. Use synthetic data and loopback only.

## 1. Workstation and foundation integration

- [x] 1.1 Recheck the inventory and configure session-local JBR and SDK paths. Install missing stable SDK Command-line Tools after license review and verify `sdkmanager.bat` and `avdmanager.bat` from OpenCode. Record Java, SDK, ADB and acceleration versions in the setup guide.
- [x] 1.2 Install the API 37 x86_64 emulator image if no suitable image exists. Create or reuse the AVD and verify boot completion, `adb devices -l` and serial-specific commands from OpenCode. Record the image revision and document launch, stop and troubleshooting for limited RAM.
- [x] 1.3 Integrate foundation 1.1 in one Studio project. Generate and check in the pinned Gradle wrapper and distribution checksum. Verify Studio sync, `gradlew.bat --version`, `:app:assembleDebug` and `:app:lintDebug` without relying on system Gradle. Check Kotlin DSL, catalog pins, Java/Kotlin target alignment, Compose and Room processing; document resolved versions and review any deviation.
- [x] 1.4 Exercise foundation 1.2 using configurable debug settings and `adb reverse`. Install the APK, launch the activity with ADB and reach FastAPI readiness from the emulator. Verify loopback-only binding and absence of development transport and secrets in release configuration. Document repeatable commands and teardown.

## 2. Session and network protection

- [x] 2.1 Extend the foundation Retrofit/OkHttp client with the two profile calls and password change. Add JVM HTTP tests for exact methods, JSON keys including null, bodyless 204, bounded timeouts, exact Origin, endpoint and cookie scope, deletion, redirect refusal and no mutation replay.
- [ ] 2.2 Apply Tink and Keystore protection as part of foundation 2.1 before persisting any cookie. Instrument restart, corruption, missing key, unavailable storage and backup exclusion. Verify that persistent data, Room, saved state, previews and logs contain no plaintext secrets and that storage failure blocks access.
- [ ] 2.3 Serialize lifecycle, logout and account changes in the shared session coordinator. Use coroutine tests for stale responses including late cookies, foreground validation, process recreation, pending logout, 204/401 cleanup, service failures and lost write responses. Document recovery and key-loss behavior.
- [x] 2.4 Reuse foundation 3.1 and run its instrumented Room close/reopen check. Confirm exported schemas contain only non-sensitive metadata and offline access to that fixture never permits account navigation.

## 3. Entry, navigation and recovery

- [ ] 3.1 Implement the REACH splash, checking state, Welcome and Login on the foundation navigation graph. Verify username and password boundaries, visibility labels, IME submission, duplicate prevention, safe rejection and password clearing with JVM and Compose tests. Check first launch and relaunch for private content flashes.
- [ ] 3.2 Confirm the browser-only Google contract against the current API. Document the native exchange prerequisite and test that web Google enabled, disabled or unavailable leaves Android password sign-in usable without Google, enrollment, registration or recovery controls.
- [ ] 3.3 Extend foundation 2.2 with actual identity and permitted account links. Exercise all seven role values, unknown role, missing grants and direct entry in tests. Confirm only two distinct eligible homes and no operational actions, placeholders or fake data.
- [ ] 3.4 Implement logout confirmation, pending logout, connection failure and session-ended screens. Test Cancel, Back, discarded edits, retry, wrong Origin, offline, timeout, 5xx, 401 and 403 including recreation. Verify protected routes and private drafts cannot return after sign-out.

## 4. Account and appearance

- [ ] 4.1 Implement self-profile view and display-name editing. Test null fields, Unicode length, control characters, cancellation, versioned save and clear, 409 comparison and explicit reapply, 422, lost response and grant withdrawal. Verify via reload that no protected field changes.
- [ ] 4.2 Implement password change with masked current, new and confirmation fields. Test mismatch, length, reuse, wrong current password, lost response, successful reauthentication and clearing of secrets. Verify only the two API fields are transmitted.
- [ ] 4.3 Apply the dashboard brand through Material 3 tokens and add Light, Dark and System settings. Use Compose tests to verify selection semantics, immediate application, OS switching and persistence across restart and logout. Record typography, palette and font licensing.
- [ ] 4.4 Check every visible control, TalkBack order and announcements, 48 dp targets, contrast, focus, insets, keyboard, landscape, compact and expanded widths, 200% text and reduced motion. Inspect emulator screenshots of every screen, both homes, unsupported role, all dialogs and recovery states in light and dark. Record the capture matrix, findings and fixes with sanitized evidence.

## 5. Integrated acceptance

- [x] 5.1 Run `:app:assembleDebug`, `:app:lintDebug`, `:app:testDebugUnitTest` and `:app:connectedDebugAndroidTest` from the wrapper. Reinstall and launch the resulting APK from OpenCode. Record build, image, commands, test counts and any skips; exclude fixtures and mock authentication from the live app.
- [ ] 5.2 Verify foundation 4.1 against migrated disposable PostgreSQL and real loopback FastAPI. Use provisioned synthetic accounts for both eligible roles and an unsupported role. Check invalid credentials, disabled account, force-stop/restart, foreground validation, sign-out, Back, idle and absolute expiry, revocation and rejection of the previous session.
- [ ] 5.3 Interrupt and restore the tunnel during validation and logout, restart while logout is pending and confirm safe retry. Exercise real profile save, clear and concurrent edit from the dashboard. Verify logout leaves the other client valid, then change password and confirm both old sessions and the old password fail while the replacement succeeds.
- [ ] 5.4 Run the [documented disposable PostgreSQL and Chromium suites](../../../README.md) including browser Origin, session, Google and account regressions. Run dashboard `npm.cmd test`, `npm.cmd run lint`, `npm.cmd run typecheck` and `npm.cmd run build`. Record failures separately from Android checks.
- [ ] 5.5 Map evidence to both Android checklists and scenarios. Remove the temporary tunnel and test data, confirm dashboard settings are unchanged and review tracked files for secrets. Run `openspec.cmd validate --all --strict` and `git diff --check`. Record limitations and keep implementation, independent verification and archive status separate on the roadmap.

## Verification checkpoint · 2026-12-30

See the [test results and remaining checks](../../../docs/android-development.md#verification-checkpoint--2026-12-30). Android Studio sync, the build, emulator launch, 8 JVM tests, 6 connected tests (including live FastAPI readiness) and lint passed. Manual sign-in and account flows were exercised with synthetic accounts. The profile load error and caregiver logout retry recovered; they remain follow-ups under 3.4, 4.1 and 5.3. The remaining boxes include coverage beyond this smoke run.
