# REACH team handoff

Use the [Docker quickstart](team/docker-quickstart.md) for independent local environments. The native fallback and optional scope setup follow.

REACH is a disaster coordination dashboard. The current demo runs on loopback
with synthetic incident records. It does not dispatch assistance. The React
dashboard sends same-origin requests through Vite to FastAPI; PostgreSQL holds
accounts, scopes, SOS reports, and coordinator decisions.

## Run a local copy

Install Python 3.14, `uv`, Node.js/npm and PostgreSQL. Docker is required for
the disposable PostgreSQL and browser tests. From the repository root, open a
PowerShell terminal and run:

```powershell
Set-Location backend
uv sync --locked
Copy-Item .env.example .env  # Only for a fresh setup; preserve an existing .env.
```

Set the following in `backend/.env`. The database line is a template: use your
own credentials and a dedicated local synthetic database.

```dotenv
REACH_DATABASE_URL=postgresql+psycopg://LOCAL_USER:LOCAL_PASSWORD@127.0.0.1:5432/LOCAL_DATABASE
REACH_BIND_HOST=127.0.0.1
REACH_BIND_PORT=8000
REACH_BROWSER_ORIGIN=http://127.0.0.1:5173
REACH_INSECURE_LOOPBACK=true
REACH_ENABLE_SYNTHETIC_SOS=true
REACH_ENABLE_GOOGLE_SIGN_IN=false
```

Percent-encode reserved characters in the database username and password.
From `backend`, migrate and provision the demo users. The operator commands
prompt for passwords without echoing them; choose different passwords for
each account. `bootstrap` is for a fresh database and runs once.

```powershell
uv run --locked alembic upgrade head
uv run --locked python -m reach_api.manage bootstrap admin
uv run --locked python -m reach_api.manage provision coordinator --operator admin --role disaster_coordinator
uv run --locked python -m reach_api
```

From a second terminal at the repository root:

```powershell
Set-Location dashboard
npm.cmd ci
npm.cmd run dev
```

Open [http://127.0.0.1:5173/login](http://127.0.0.1:5173/login).
If you choose different ports, set the exact `REACH_BROWSER_ORIGIN` in the API
and set `REACH_API_TARGET` in the Vite process to the API's loopback origin.
Use the configured hostname as well as port: `localhost` and `127.0.0.1`
are different browser origins.

## Accounts and record access

| Role | What it means in the current milestone |
|---|---|
| Administrator (`administrator`) | Manages accounts. This role alone does not grant incident access. |
| Disaster coordinator (`disaster_coordinator`) | Views and acts on incidents in assigned scopes. Synthetic intake requires one eligible scope and the synthetic channel flag. |
| Affected individual (`affected_individual`) | Has the reporter grant; SOS submission still requires the correct household binding. |
| Authorised caregiver (`authorised_caregiver`) | Defined account role; caregiver reporting workflow is not enabled by this milestone. |
| Rescue team (`rescue_team`) | Defined account role; dispatch and rescue workflows are planned. |
| Volunteer (`volunteer`) | Defined account role with self-service access; matching and operational workflows are planned. |
| Shelter manager (`shelter_manager`) | Defined account role; shelter operations are planned. |

For an interactive demo in a **new local synthetic database**, the operator
can run this in `psql` against that database after provisioning `coordinator`.
Use an account with no existing scope assignments for this example:

```sql
WITH demo_scope AS (
  INSERT INTO record_scope (id, name)
  SELECT gen_random_uuid(), 'Synthetic demo district'
  FROM account
  WHERE username = 'coordinator' AND active AND role = 'disaster_coordinator'
  ON CONFLICT (name) DO UPDATE SET name = EXCLUDED.name
  RETURNING id
)
INSERT INTO coordinator_scope (scope_id, user_id)
SELECT demo_scope.id, account.id
FROM demo_scope
CROSS JOIN account
WHERE account.username = 'coordinator'
  AND account.active AND account.role = 'disaster_coordinator'
ON CONFLICT DO NOTHING;
```

The browser harness provisions its own synthetic accounts, scopes, and reports.
It does not use these local accounts or require real Google credentials.

## Google sign-in and troubleshooting

- **Google shows the wrong app name:** Google reads the app name from the OAuth
  project's Branding settings. Use an OAuth client from a REACH-branded Google
  Cloud project rather than changing branding for an unrelated app.
- **No Google button:** Check the migration, local OAuth configuration, and API
  restart. `GET /api/v1/auth/google/availability` through the dashboard should
  return `{"available":true}` when enabled and ready.
- **“No current Google linking approval”:** An administrator must approve the
  exact Google address for the existing REACH account. Sign in with your REACH
  password first, then link under **My profile → Google sign-in**. Google sign-in
  on the login page works only after the link is complete.
- **Google blocks sign-in:** Check the exact redirect URI and whether the
  address is allowed by the consent screen's audience or test-user settings.
- **Dashboard opens but sign-in fails:** Check
  `GET /api/v1/health/ready` through the dashboard origin. A `503` points to
  API/database readiness, not an invalid password. Recheck the database URL,
  migration, API port and Vite proxy.

See [Google sign-in on loopback](google-sign-in.md) for exact paths, the
approval and revocation commands, and synthetic verification.

## Share access privately

Share individual passwords or OAuth configuration through the team's approved
password manager or private secret store. A teammate can also bootstrap their
own local database and choose their own test passwords. Keep database
connections, OAuth secrets, account passwords, personal email mappings,
database backups and exports out of the repository. Git tracks only
[the environment template](../backend/.env.example).
