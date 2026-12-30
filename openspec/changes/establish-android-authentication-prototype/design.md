# Design

## Context

See the [proposal](proposal.md), [account shell](specs/android-account-shell/spec.md) and [session protection](specs/android-session-protection/spec.md). The Android project now lives in `android/`; see the [development guide](../../../docs/android-development.md) for the toolchain and first verification checkpoint. The active [Android foundation](../establish-android-foundation/design.md) remains the source of its five requirements and nine acceptance scenarios. The active [authentication foundation](../establish-authentication-foundation/tasks.md) has four outstanding security tasks.

### Sources and boundaries

- [Checked-in SRS v1.1](../../../docs/REACH_SRS.pdf) §§2.3–2.4, 3.1, 4.16, 5 and Appendix C distinguish affected individuals and authorised caregivers, reserve authorization for the service and leave device support open. The earlier foundation cites v2.1, the edition indexed by `REACH_CONTEXT.md`. Use the checked-in PDF for this work. Account access contributes to REACH-REQ-76 and local protection to REQ-77. Loopback HTTP cannot satisfy transport encryption. No claim of full REQ-76–80 compliance.
- [SDD](../../../docs/SDD.pdf) §§1.1, 1.17 and 2 separate Android, the authoritative service and storage. Android uses FastAPI only. Possession of a caregiver account establishes no household consent or access. Registration in a use-case diagram provides no public provisioning contract.
- [Technology stack](../../../docs/REACH_Tech_Stack.pdf) pp. 1–2 recommends Kotlin 2.5, Compose Material 3, MVVM, Room, Retrofit 3, OkHttp, revocable sessions, Google Tink and Android Keystore. The [self-service](../add-user-role-management/specs/user-role-management/spec.md) and [Google](../add-google-authentication/specs/google-sign-in/spec.md) deltas define existing service boundaries.

### Read-only Windows inventory · 2026-12-29

| Component | Observed | Action after approval |
|---|---|---|
| Host | Windows 11 x64 build 26300, Intel i7-11800H, 8 GiB RAM, about 157 GiB free on C:. Emulator acceleration check returned 0, WHPX usable. | Run one modest AVD. Schedule browser regression separately from Gradle and emulator work. |
| Android Studio | 2026.2.3.7, build AI-262.10968.63.2623.17261753 under `%ProgramFiles%\Android\Android Studio`. Bundled `jbr` Java and javac both 25.0.4.1. | Open `android/` as the Gradle root. Point Studio's Gradle JVM and the command session's `JAVA_HOME` at the same JBR. |
| SDK | `%LOCALAPPDATA%\Android\Sdk`, Android 17 `platforms;android-37.0` rev 2, `REL`, corresponding sources, Build Tools 36.0.0. | Reuse the installed platform and tools. Let Studio write ignored `local.properties` for the local SDK. |
| Device tools | Platform Tools 37.0.3, ADB 1.0.41, emulator 37.3.10. `emulator -list-avds` returned no entries. No installed system images, running emulator or ADB process observed. | Install one stable x86_64 image, create and boot a named AVD, then check `adb devices -l`. No daemon or device was started for discovery. |
| Build and CLI | No `cmdline-tools` in this SDK, `sdkmanager`/`avdmanager` unavailable. No Gradle on PATH, standard wrapper cache or project wrapper detected. Java, Studio, emulator and ADB also absent from PATH. `JAVA_HOME`, `ANDROID_HOME`, `ANDROID_SDK_ROOT`, `GRADLE_USER_HOME` and custom AVD paths unset in this shell. | Use SDK Manager for stable Command-line Tools and any required license review. Set process-local `ANDROID_HOME` and tool paths for OpenCode; avoid global changes. Bootstrap a pinned wrapper once. |

## Goals / Non-Goals

**Goals:** One reproducible Studio and CLI build, one server identity per app session, and a small account experience usable under connection loss, large type and changing themes. Use disposable synthetic data, including for screenshots.

**Non-Goals:** Release distribution, physical-device certification, persistent offline access, background sync, relay, SOS, location, AI, rescue, shelter and other operational screens. No new accounts, public password reset, Google enrollment, deployment configuration or replacement backend.

## Decisions

### 1. Extend one app in dependency order

Apply the [foundation checklist](../establish-android-foundation/tasks.md) once. It owns scaffold and transport (1.1–1.2), session and role navigation (2.1–2.2), Room (3.1) and base verification (4.1). Apply the protection constraints below from the first persisted cookie. Reuse the resulting components and evidence in this change; complete and verify the foundation before accepting the account shell. Keep separate checklists and archive decisions. A second mobile project or competing `android-foundation` delta would split ownership.

Use a single `:app` module, Gradle Kotlin DSL, a version catalog and a checked-in wrapper. Compile against API 37.1: the first Gradle metadata check showed that Compose 1.13.1 in the pinned BOM requires it, and [AGP 9.4.1 supports it](https://developer.android.com/studio/releases#api-level-support). Keep target API 37.0, the API 37.0 emulator image and minimum API 26 for this development build. Reassess product minimum and device coverage before release. No dependency versions were changed for this correction.

| Candidate pins for the first sync | Reason and verification |
|---|---|
| Gradle 9.6.0, Android Gradle Plugin (AGP) 9.4.1, Kotlin and Compose compiler plugin 2.5.0, KSP 2.3.16 | [Studio compatibility](https://developer.android.com/studio/releases), [AGP 9.4](https://developer.android.com/build/releases/agp-9-4-0-release-notes), [Kotlin compatibility](https://kotlinlang.org/docs/gradle-configure-project.html) and [Gradle JVM support](https://docs.gradle.org/current/userguide/compatibility.html) overlap here. Use [built-in Kotlin](https://developer.android.com/build/migrate-to-built-in-kotlin) with an explicit Kotlin plugin dependency for 2.5.0. Do not apply `org.jetbrains.kotlin.android` a second time. Use JVM 17 bytecode consistently in Java and Kotlin while running Gradle on JBR 25. |
| [Compose BOM](https://developer.android.com/develop/ui/compose/bom) 2026.12.00 (Material 3 1.5.0), Activity Compose 1.13.1, Lifecycle 2.11.1, Navigation Compose 2.10.2, Core SplashScreen 1.2.0 | Align runtime, tooling and Compose UI tests on the stable BOM. Pin the separate AndroidX libraries independently. |
| Coroutines Android/test 1.11.0, Retrofit and Gson converter 3.0.0, OkHttp and matching HTTP test fixture 5.5.1, Room 2.8.5, Preferences DataStore 1.3.0, Tink Android 1.24.0 | Verify actual dependency resolution, Room processing, JSON null serialization, cookie behavior and instrumented Keystore support. Use JUnit and AndroidX test runner with pinned stable versions. |

These are proposed stable versions from published compatibility and repository metadata. No dependencies were resolved or built during planning. Verify the Gradle distribution checksum, Studio sync, `dependencyInsight`, KSP schema export, debug dexing, lint and release configuration before accepting pins. Record any conflict and proposed deviation for review before substituting; avoid dynamic versions and preview channels.

### 2. Reproducible development environment

After approval, provision these prerequisites in the existing Android SDK and the one foundation project:

1. **SDK Command-line Tools:** Install the stable package through Studio's SDK Manager if still missing so OpenCode can use `sdkmanager.bat` and `avdmanager.bat`. Verify both resolve from that SDK and confirm required licenses before installing packages.
2. **Emulator system image:** Reuse a compatible installed image or install `system-images;android-37.0;google_apis;x86_64` from the [image index](https://dl.google.com/android/repository/sys-img/google_apis/sys-img2-3.xml). The installed compile platform is separate from the image needed to boot the emulator.
3. **Android Virtual Device:** Reuse a suitable API 37 x86_64 AVD or create `REACH_API_37` with a compact phone profile, hardware acceleration and about 2 GiB guest RAM. Substitute the actual AVD name in the launch command below if reusing one.
4. **Gradle wrapper:** Generate the pinned wrapper in `android/` using Studio or a checksum-verified Gradle distribution. Commit `gradlew`, `gradlew.bat`, `gradle/wrapper/gradle-wrapper.jar` and `gradle/wrapper/gradle-wrapper.properties`, including the distribution SHA-256 in the properties file. Verify the wrapper runs with the bundled JDK without requiring a system Gradle installation.

Keep SDK files, absolute paths, AVD data, signing material, evidence containing secrets and local settings out of Git.

The following is the proposed operator sequence **after** provisioning. Resolve tools from `ANDROID_HOME` and `JAVA_HOME` in the terminal. Use the selected emulator serial, actual debug package and resolved launcher activity. Wait for `sys.boot_completed=1`; stop if the target is ambiguous.

```text
emulator -avd REACH_API_37
adb devices -l
adb -s <serial> reverse tcp:8000 tcp:8000
gradlew.bat --version
gradlew.bat :app:assembleDebug :app:lintDebug :app:testDebugUnitTest
adb -s <serial> install -r <debug-apk>
adb -s <serial> shell am start -W -n <debug-package>/<launcher-activity>
gradlew.bat :app:connectedDebugAndroidTest
adb -s <serial> shell am force-stop <debug-package>
adb -s <serial> reverse --remove tcp:8000
```

Run Gradle from `android/` with `ANDROID_SERIAL` set and only the test AVD connected. Relaunch after force-stop for restoration evidence before teardown. Capture emulator PNGs with `screencap -p` to a device file, `adb pull` and remove the device file, avoiding binary corruption from Windows PowerShell redirection.

### 3. Network and native authentication

Keep the [foundation tunnel](../establish-android-foundation/design.md) as the default. `adb reverse` lets Android call `http://127.0.0.1:8000/` with FastAPI bound to `127.0.0.1:8000` and explicit `REACH_INSECURE_LOOPBACK=true`. This avoids a LAN listener and the need to extend cleartext rules to `10.0.2.2`. Do not silently switch hosts. Configure the debug base URL and expected mutation Origin independently using ignored local build properties. Validate scheme, loopback host and port against the chosen run configuration.

For the dedicated foundation run, use the documented `REACH_BROWSER_ORIGIN=http://127.0.0.1:8000`. To share a synthetic test API with Vite, use its existing exact Origin (typically `http://127.0.0.1:5173`) on both clients' mutations. Preserve the dashboard configuration; one server accepts one Origin. Never copy local `.env` into an APK. Treat Origin as a request compatibility requirement, never proof of native app identity. Release builds disable cleartext, development endpoints and debug session storage.

Use one destination-restricted Retrofit/OkHttp client. Disable redirects, transparent retry of mutations, HTTP caching and body/header logging. Set bounded connect/read/call timeouts (initially 5/10/15 seconds). Keep the server's revocable cookie flow; a bearer-token endpoint would duplicate the existing authority. Allow only the configured host-only session cookie, enforce scheme, host, port, path, expiration and Secure rules and process deletion. Use `reach_session_dev` for explicit HTTP loopback. Preserve the service's `__Host-reach_session` HTTPS semantics and browser HttpOnly and SameSite protections. Never bridge browser cookies. A connectivity callback is advisory; an emulator tunnel can work without validated internet.

#### Existing contract

All paths below are relative to `/api/v1`. All writes require exactly one configured `Origin`. Use JSON for bodies and handle bodyless 204 responses. Inspect [auth](../../../backend/reach_api/http/auth.py), [account routes](../../../backend/reach_api/http/accounts.py), [permissions](../../../backend/reach_api/identity/permissions.py) and [sessions](../../../backend/reach_api/identity/sessions.py).

| Call | Request and result | Android handling |
|---|---|---|
| `GET /health/ready` | Service readiness only | Diagnose connectivity in setup. Never use readiness for access. |
| `POST /auth/login` | `{username,password}` → 204 + fresh cookie; 401 `invalid_credentials` also covers disabled users | Raw username ≤128 characters, trimmed 3–64 ASCII letters/digits or `._-`, case-insensitive. Password 1–128, never trim. Require a usable cookie and `/me` before navigation. |
| `GET /auth/me` | 200 `{id,username,role,permissions}`; requires `account:read-self` | Validate on login, cold start, foreground and recovery. Treat missing or malformed identity as unusable. Server enforces configurable idle/absolute deadlines (defaults 1,800/28,800 seconds). No background keepalive. |
| `GET /account/profile` | 200 `{id,username,display_name,role,active,created_at,updated_at,version}` | Require read-self and matching current ID and role. Handle null name and dates honestly. |
| `PATCH /account/profile` | `account:edit-self`; `{display_name,version}` → 200 updated profile; 409 `conflict` | Trim to ≤100 Unicode code points; reject control characters before trimming. Send an explicit JSON null to clear. Use the returned positive version; reload before resolving conflicts. |
| `POST /auth/password` | `{current_password,new_password}` → 204 and cookie deletion; 400 `password_change_rejected` | Gate on `account:change-own-password`; service verifies session and current password. Different replacement 12–128 code points, exact local confirmation. Success revokes all account sessions. |
| `POST /auth/logout` | No body → 204 clears current cookie and revokes only this session; 401 means it is already unusable | Confirm locally, suppress restoration durably, then call the service. A timeout or 5xx leaves logout pending. |

Protected 401 clears identity and opens session-ended recovery. A 403 `forbidden` withdraws the action and refreshes grants once; an unusable `/me` blocks access without a retry loop. A 403 `invalid_origin` indicates setup failure. Map 422 to safe input guidance, missing profile or unexpected responses to explicit failure, and unavailable service/timeouts to retry. Never render raw error bodies. A lost write response requires reconciliation, not resubmission.

#### Google compatibility decision

The [current flow](../../../backend/reach_api/http/google_auth.py) uses `/auth/google/availability`, an Origin-checked start, a browser binding cookie, single-use state, nonce, PKCE and a browser callback that sets the browser's REACH cookie and redirects to `/dashboard`. A Custom Tab cannot make that cookie available to OkHttp. There is no Android ID-token exchange or application handoff. Hide Google on Android even when the web flag is true. Do not embed a WebView, copy cookies or ship a client secret.

A separate change could evaluate Android Credential Manager with a registered package/signing certificate, a server-validated, replay-protected exchange, existing approved subject links and a fresh revocable REACH session. Require cancellation, invalid identity, disabled account and revocation evidence before offering it. Preserve the dashboard's seven-role flow and private operator configuration.

### 4. State and storage

Use MVVM with one activity, Navigation Compose and a session coordinator shared by screen ViewModels. Expose immutable `StateFlow` collected with lifecycle awareness. Coroutines call injected session and self-profile repositories. Keep transport DTOs outside Compose. Use a small application container. Room remains the foundation's schema-tested, non-sensitive metadata store. Preferences DataStore holds only the theme.

Use Tink authenticated encryption with a keyset protected by Android Keystore. Keep the encrypted cookie record and logout state in atomic app-private no-backup storage with transfer exclusions. Bind it to the endpoint and format version. Require working key protection; reject plaintext keyset fallback. Never persist passwords, profile drafts, grants or navigation arguments containing account data. Mask and clear passwords on background, disposal and submission; suppress sensitive task previews. If the record is unreadable or a secure write fails, lock access, invalidate the local restoration path, attempt remote logout when possible and explain any unconfirmed result.

Serialize session transitions. Associate requests and pending cookie changes with a generation; commit responses only if still current. Isolate each attempt's cookie jar so a late `Set-Cookie` cannot escape cancellation. Rebuild the protected graph only from validated state; clear it and private ViewModels on logout or expiry. On confirmed logout atomically replace the active record with pending logout **before** sending. Only a logout retry can consume that record; 204 or 401 removes it. If local persistence fails, remove or invalidate the previous key before allowing another launch to restore. Never infer server logout from local deletion.

### 5. Screen flow and visual verification

| Screen or state | Content and transitions |
|---|---|
| Splash / checking | System splash with REACH wave mark, then neutral checking content if needed. No fixed delay. Route to pending logout, Welcome, correct home, unsupported role or recovery. |
| Welcome → Login | Short existing-account introduction and one sign-in action. Labelled username/password, Show/Hide, inline feedback and keyboard Next/Done. Disable duplicate submissions. Back to Welcome. |
| Home | Separate `affected_individual` and `authorised_caregiver` destinations with shared account layout. Show real username and role, Profile, Settings and Sign out. No SOS action even with `sos:submit`. Remaining five roles or unknown roles receive a clear unsupported message and sign-out only. |
| Profile → Edit / Change password | Show account details and timestamps. Provide Save and Cancel for display name; review conflicts explicitly. Protect unsaved changes on voluntary exit. Password screen has three masked fields and guidance about signing in again on all devices. |
| Settings | One radio group: System (default), Light, Dark. Apply immediately, including system bars and dialogs. Return to the existing home without resetting the session. |
| Logout confirmation | Explain discarded edits. Cancel/Back preserves the screen. Confirm locks the graph. Success → Login; unknown result → pending logout retry. |
| Connection failure / session ended | Explain offline, unavailable or timed-out service with a safe retry for the interrupted step. Retry login requires re-entry. Revalidate before restoring same-account drafts. Session ended → Login with cleared history. |

Follow the dashboard [wave mark and wordmark](../../../dashboard/src/reach/public-entry.tsx) and [theme](../../../dashboard/src/index.css). Use local licensed Inter, slate `#F8FAFC`, white surfaces, navy `#0B1729`, pale blue `#EFF6FF` and restrained red for critical feedback. Start dark surfaces at `#111E28` with readable light foregrounds. Use Material 3 semantic tokens, 8 dp spacing rhythm, 12–16 dp corners, subtle elevation for dialogs and a single clear primary action. Use grouping and headings in place of repeated cards. No decorative gradients or filler.

Use a scrollable single column with comfortable side margins and a centered form capped around 480 dp on expanded screens. Handle system bars, cutouts and IME insets once; bring focused fields and errors into view. Respect system animation scale, using short transitions only for navigation or state changes. Check TalkBack traversal, error announcements, 48 dp targets, 4.5:1 normal text and 3:1 meaningful control contrast.

Skill inventory: no dedicated Android, Kotlin, Compose or Material 3 skill was available. Use Android platform guidance and Material components. Apply `no-ai-design-slop` to screen hierarchy and `workflow-progress-screenshots` to real emulator captures during implementation. Browser screenshots apply only to dashboard regressions. Capture each screen, both homes, dialogs and recovery states in both themes; inspect before sharing. Include 320–360 dp, expanded ≥600 dp, landscape, 200% text, keyboard open, System switching and reduced motion. Record serial-independent device profile, build, theme, font scale and outcome. Use only synthetic identities, empty password fields and sanitized evidence.

## Risks / Trade-offs

- Low host memory → limit Gradle workers, close unused IDE windows, run one emulator and separate heavy suites. Record resource failures; retain emulator acceptance as a gate.
- Debug HTTP exposes data on the local development path → isolate test data and tunnel, verify release exclusions and retain all final security gates.
- Local cookie expiry and remote revocation can differ → require server validation and protect against stale callbacks. No offline authority or immediate remote push invalidation is assumed.
- An account edit may commit before a connection drops → report uncertainty, revalidate, reload the profile version or require password re-entry. Do not replay the write.

## Migration Plan

No production rollout or schema migration is proposed. After approval, use a migrated disposable PostgreSQL database and the existing FastAPI provisioning tools. Verify both Android changes and dashboard regressions before updating their statuses. For cleanup, revoke remaining test sessions or dispose of the isolated database, remove only the selected tunnel, uninstall the test package and stop the test AVD. Restore process-local settings and retain the user's Studio installation, other devices and dashboard configuration.
