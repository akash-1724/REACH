# Android development

REACH Android development targets a synthetic-data FastAPI service bound to Windows loopback. Use the [Android foundation checklist](../openspec/changes/establish-android-foundation/tasks.md) and the [authentication prototype checklist](../openspec/changes/establish-android-authentication-prototype/tasks.md) to track implementation and verification.

## Windows tools

The development workstation has Android Studio 2026.2.3.7 with JetBrains Runtime 25.0.4.1 (Java and javac), Android SDK Platform 37.0 revision 2, Build Tools 36.0.0, Platform Tools 37.0.3 (ADB 1.0.41), and Emulator 37.3.10. The emulator acceleration check confirmed WHPX is usable on Windows build 26300.

Set the tool paths in each new OpenCode PowerShell session. If Android Studio or the SDK is installed elsewhere, substitute its actual path. These commands do not change the machine-wide environment.

```powershell
$env:JAVA_HOME = "$env:ProgramFiles\Android\Android Studio\jbr"
$env:ANDROID_HOME = "$env:LOCALAPPDATA\Android\Sdk"
$sdkTools = "$env:ANDROID_HOME\cmdline-tools\24.0\bin"
$env:Path = "$env:JAVA_HOME\bin;$sdkTools;$env:ANDROID_HOME\platform-tools;$env:ANDROID_HOME\emulator;$env:Path"

java.exe -version
javac.exe -version
sdkmanager.bat --version
avdmanager.bat list avd
adb.exe version
emulator.exe -accel-check
```

On a new workstation, install stable Android SDK Command-line Tools through Studio's SDK Manager and use the installed version in `$sdkTools`. Review required SDK licenses before installing packages. The API compile platform and emulator system image are separate packages. Command-line Tools 24.0 was installed and verified from OpenCode: `sdkmanager.bat --version` reports Android CLI 1.1.17205650, and `avdmanager.bat list avd` runs successfully. The 24.0 `sdkmanager.bat` delegates to Android CLI and reports that the separate `--licenses` step is no longer needed.

## Gradle project

Open `android/` in Studio and select the bundled JBR as the Gradle JDK. From PowerShell with the environment above:

```powershell
Set-Location android
.\gradlew.bat --version
.\gradlew.bat :app:assembleDebug :app:lintDebug :app:testDebugUnitTest
```

The repository wrapper pins Gradle 9.6.0 and verifies the distribution checksum. `gradlew.bat --version` passed on the workstation with the bundled JBR 25.0.4.1. Java and Kotlin target JVM 17. The installed stable `platforms;android-37.1` revision 1 is the compile platform required by the pinned Compose libraries. The target API and emulator image remain 37.0. Device verification uses the `.debug` package and the AndroidX test runner.

If the wrapper cannot download Gradle after following the official redirect, download the [same distribution](https://downloads.gradle.org/distributions/gradle-9.6.0-bin.zip) and compare its SHA-256 with `distributionSha256Sum` in `android/gradle/wrapper/gradle-wrapper.properties`. Place the verified ZIP in the wrapper cache entry created by the failed attempt, under `%USERPROFILE%\.gradle\wrapper\dists\gradle-9.6.0-bin`. Rerun the wrapper with the original checked-in URL and checksum.

If Gradle reports a DNS lookup failure for `dl.google.com` when the exact URL responds over IPv4, retry with `$env:JAVA_TOOL_OPTIONS = '-Djava.net.preferIPv4Stack=true'` in that shell. This recovered dependency resolution on the development workstation without changing machine-wide settings or Maven sources.

The app uses Inter from Google Fonts. The bundled font's SIL Open Font License is in `android/app/src/main/assets/licenses/inter-ofl.txt`.

## Emulator

If the image download fails from OpenCode, finish it in Android Studio:

1. Open **Tools → SDK Manager → SDK Platforms** and check **Show Package Details**. Expand Android 17 / API 37.0 and select **Google APIs Intel x86_64 Atom System Image**. Choose the Google APIs image, not the Google Play or ARM64 image. Click **Apply** and complete the download on a stable connection; it is about 2 GB. Keep the separate API 37.1 compile platform installed.
2. Open **Tools → Device Manager → Create Virtual Device**. Select **Pixel 5**, choose the installed API 37.0 Google APIs x86_64 image, and name the AVD `REACH_API_37`. In advanced settings, use roughly 2 GiB RAM on the 8 GiB development machine. Finish and launch it. Close unused IDE or browser windows if the emulator runs out of memory.
3. Copy the resulting `adb.exe devices -l` serial and the `sys.boot_completed` output (below). If the image still will not download, try again from a connection that can sustain downloads from `dl.google.com`; send the SDK Manager error and the elapsed time if it still fails.

The equivalent CLI setup, for a machine that can complete the download:

```powershell
android.exe --no-metrics --sdk="$env:ANDROID_HOME" sdk install 'system-images;android-37.0;google_apis;x86_64'
'no' | avdmanager.bat create avd -n REACH_API_37 -k 'system-images;android-37.0;google_apis;x86_64' -d pixel_5
emulator.exe -avd REACH_API_37 -memory 2048
```

Run the emulator in its own terminal. In a second terminal, use `adb.exe devices -l` to identify its serial and `adb.exe -s <serial> shell getprop sys.boot_completed` to confirm the value is `1`. Use that serial in all test commands. `adb.exe -s <serial> emu kill` stops only that emulator. On the 8 GiB development machine, run one AVD and separate emulator runs from browser regressions. Use `-no-snapshot-load` if a saved snapshot fails to boot.

## Loopback backend

Follow the [backend setup](../README.md) with a disposable migrated PostgreSQL database. Set these values in the FastAPI process:

```powershell
$env:REACH_BIND_HOST = '127.0.0.1'
$env:REACH_BIND_PORT = '8000'
$env:REACH_BROWSER_ORIGIN = 'http://127.0.0.1:8000'
$env:REACH_INSECURE_LOOPBACK = 'true'
```

Use `adb.exe -s <serial> reverse tcp:8000 tcp:8000` to route the emulator's loopback requests to that listener. Confirm localhost readiness before testing the app. The debug variant uses the API and mutation Origin above by default. Override the port with `-PreachApiPort=<port>` and match the emulator-side reverse port to it. If sharing an API with Vite, use `-PreachBrowserOrigin=http://127.0.0.1:5173` to match the server's configured Vite Origin; retain the dashboard configuration. Release has no development API URL and does not allow cleartext.

At the end of the run, use `adb.exe -s <serial> reverse --remove tcp:8000` (substitute the actual emulator-side port). Stop the isolated FastAPI process and dispose of its test database independently of any dashboard or personal device.

## Run the first device checks

1. Open `C:\Projects\REACH\android` as the project in Android Studio. Under **Settings → Build, Execution, Deployment → Build Tools → Gradle**, select the bundled JBR as the Gradle JDK. Choose **File → Sync Project with Gradle Files**. Keep the `debug` build variant.
2. Prepare a disposable PostgreSQL database as in [Backend setup](../README.md). In an interactive PowerShell in `backend/`, set `REACH_DATABASE_URL` to that database and use the FastAPI environment above. Set `REACH_ENABLE_GOOGLE_SIGN_IN=false` and `REACH_ENABLE_SYNTHETIC_SOS=false` for this run. Use throwaway passwords at the hidden prompts; do not put them on a command line.

   ```powershell
   .\.venv\Scripts\python.exe -m alembic upgrade head
   .\.venv\Scripts\python.exe -m reach_api.manage bootstrap android-test-admin
   .\.venv\Scripts\python.exe -m reach_api.manage provision android-test-individual --operator android-test-admin --role affected_individual
   .\.venv\Scripts\python.exe -m reach_api.manage provision android-test-caregiver --operator android-test-admin --role authorised_caregiver
   .\.venv\Scripts\python.exe -m reach_api
   ```

3. In a separate PowerShell with the Android paths above, substitute the actual ADB serial and perform the checks:

   ```powershell
   $env:ANDROID_SERIAL = 'emulator-5554'
   adb.exe devices -l
   adb.exe -s $env:ANDROID_SERIAL shell getprop sys.boot_completed
   Invoke-RestMethod http://127.0.0.1:8000/api/v1/health/ready
   adb.exe -s $env:ANDROID_SERIAL reverse tcp:8000 tcp:8000
   Set-Location C:\Projects\REACH\android
   .\gradlew.bat :app:assembleDebug :app:testDebugUnitTest :app:lintDebug
   adb.exe -s $env:ANDROID_SERIAL install -r .\app\build\outputs\apk\debug\app-debug.apk
   adb.exe -s $env:ANDROID_SERIAL shell am start -W -n org.reach.mobile.debug/org.reach.mobile.MainActivity
   .\gradlew.bat :app:connectedDebugAndroidTest '-Pandroid.testInstrumentationRunnerArguments.reachLive=true'
   ```

   Expect boot status `1`, FastAPI status `ready`, a successful APK install, and the REACH welcome screen. The connected suite opts into a real FastAPI readiness check with `reachLive=true`. Without that flag, readiness is skipped; the other instrumentation tests do not require the backend.
4. Sign in with the synthetic individual and caregiver accounts and verify the role label. Check an incorrect password, the unsupported administrator role, Settings in Light/Dark/System, display-name save/clear and password change. Force-stop and relaunch to verify restoration. Remove the ADB reverse mapping briefly to check safe recovery, then restore it and retry. Confirm logout prevents Back navigation into account data. Keep any screenshots synthetic and capture password screens with empty password fields.
5. Share test output and failures without passwords, database URLs, cookies, or OAuth tokens. Android test reports are under `android/app/build/reports/`. Full scenario verification, release manifest checks and backend/dashboard regressions are tracked in the OpenSpec checklists linked above.

## Verification checkpoint · 2026-12-30

Android Studio synced the Gradle project. The resolved build uses Gradle 9.6.0, AGP 9.4.1, Kotlin and the Compose compiler plugin 2.5.0, KSP 2.3.16, Compose 1.13.1 with Material 3 1.5.0, Room 2.8.5, Retrofit 3.0.0, OkHttp 5.5.1, coroutines 1.11.0, DataStore 1.3.0 and debug-only Tink 1.24.0. The compile platform is API 37.1 revision 1; the installed `REACH_API_37` Pixel 5 AVD uses API 37.0 Google APIs x86_64 **revision 7**.

| Check | Result and evidence |
|---|---|
| Studio sync, ADB, debug APK | Studio log shows sync completed. Operator confirmed boot, ADB targeting, installation and launch; the device launch test also passed. |
| JVM tests | **8 passed, 0 skipped.** HTTP contracts, timeout and replay, cookie scope and expiry, session restoration, cancellation and pending logout. Local report: `android/app/build/reports/tests/testDebugUnitTest/index.html`. |
| Connected device tests | **6 passed, 0 skipped.** Launch, Room reopen, three encrypted-storage checks and real FastAPI readiness through ADB reverse. Local report: `android/app/build/reports/androidTests/connected/debug/index.html`. |
| Android lint | **0 errors, 3 warnings:** two Android Gradle Plugin update advisories and one missing launcher icon. Local report: `android/app/build/reports/lint-results-debug.html`. |
| Release configuration | Unsigned APK assembled; manifest disables cleartext, omits the debug network policy and disables backup. Release build constants for development endpoint and Origin are empty. |

The operator manually exercised sign-in for both supported roles, wrong-password rejection, the unsupported administrator role, Light/Dark/System themes, display-name save and clear, password change and subsequent sign-in, force-stop restoration, offline retry, and logout with protected Back navigation. The operator stopped the emulator and removed the disposable backend and database.

Two observations remain open. Profile loading intermittently showed a connection error and recovered on retry. Caregiver logout needed a retry before it completed. The cause of either event was not established. On a repeat run, correlate the operation, timestamp, HTTP status or timeout and server request ID when available. Do not capture credential or cookie values. Cover repeated profile loads, logout with and without a deliberately interrupted tunnel, and pending logout after a process restart.

The smoke run did not cover the full checklist: expired and revoked sessions against the live service, concurrent profile edits, interrupted writes, the full accessibility and screenshot matrix, and full backend/Chromium regression remain open. The dashboard's 106 unit tests, lint, TypeScript and build passed. The combined database-backed regression timed out; the SOS correction test passed on its isolated rerun.
