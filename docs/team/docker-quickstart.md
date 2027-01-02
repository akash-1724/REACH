# Run REACH on Windows

Use synthetic data only. Each teammate keeps a separate local database. Keep the private .env file and backups out of Git and shared folders.

1. Install [GitHub Desktop](https://desktop.github.com/) and [Docker Desktop](https://docs.docker.com/desktop/setup/install/windows-install/). Follow [Microsoft's WSL instructions](https://learn.microsoft.com/windows/wsl/install) for WSL 2. Enable virtualization if Docker asks. Restart Windows if prompted.
2. Start Docker Desktop with Linux containers and wait until the engine is running. Leave room for images and backups. You do not need Python, Node or PostgreSQL on Windows for these services.
3. In GitHub Desktop choose File → Clone repository. Select REACH and an ordinary local folder. If testing before the Docker changes are merged, select `containerize-reach-development-environment` under **Current branch**. Open the folder in Explorer. Never copy another developer's .env or volume.
4. Double-click **Setup-REACH.bat**. Leave the window open during downloads. When asked, type YES to create your own first administrator. Enter a unique password at the hidden prompt. Press Enter to skip. There is no default login.
5. On later days open **Start-REACH.bat** and choose 1. Open [the dashboard](http://127.0.0.1:5173) after the ready message. Choose 2 for API and database alone, 3 to connect Android or 4 for automated checks. The other choices show status, show recent logs, restart, stop, back up or exit. Exit leaves services running.
6. Edit normally in OpenCode or your preferred editor. Save Python or dashboard source and check reload. Fetch and pull reviewed updates in GitHub Desktop after protecting local edits. Use **Restart-REACH.bat** to rebuild changed dependencies and migrate. Coordinate responsibilities in GitHub Projects.
7. Use **Check-REACH.bat** for readiness and **Stop-REACH.bat** to finish. Stopping retains your data.

## Accounts and Android

From a terminal in the repository, run the first command only if you skipped administrator setup. Substitute your chosen usernames.

```powershell
docker compose -f compose.yaml exec api python -m reach_api.manage bootstrap admin
docker compose -f compose.yaml exec api python -m reach_api.manage provision coordinator --operator admin --role disaster_coordinator
docker compose -f compose.yaml exec db psql -U reach -d reach
```

Use the [team scope example](../team-handoff.md) in that database only if you need a synthetic test district. Exit psql with `\q`. A role alone does not grant incident access. Synthetic intake and Google are off by default. Do not use real emergency information.

Install [Android Studio](https://developer.android.com/studio) separately. Follow the [device guide](../android-development.md) to boot REACH_API_37 or connect an authorized USB device. Choose 3 and select the serial if prompted. This starts the API and database, leaving the dashboard stopped. For joint testing start full mode after connecting. Use the Gradle properties printed by the launcher for the debug build. The phone connects to its own loopback via USB or emulator forwarding. Never open firewall ports or substitute a LAN address.

## Problems and recovery

- If Docker is unavailable, open Docker Desktop and check Linux mode. Wait for it to finish starting. If another launcher is open, finish that session first.
- If a port is busy, leave the other app alone. Change API_PORT or WEB_PORT in the root .env to an unused number, restart and follow the printed addresses. Update Android and optional Google settings too.
- If files are missing, confirm your branch and run Setup again. Recover a lost .env from your own private copy before continuing with an existing database. A new project ID selects a different volume.
- If a migration fails, stop and share the revision numbers with the backend owner. Do not reset Docker or delete volumes. For delayed edits try VITE_POLL=true and restart.
- Use **Backup-REACH.bat** before major updates. Keep the dump and checksum together in private storage. Follow [restore checks and recovery](docker-maintenance.md) before replacing anything. Share only redacted errors.
- Native startup remains available in the [team handoff](../team-handoff.md). Stop Compose first if ports overlap.
