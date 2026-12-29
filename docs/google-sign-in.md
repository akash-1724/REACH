# Google sign-in on loopback

Google sign-in is optional. Every Google user needs an existing, active REACH
account. Its role and record scopes are managed in REACH. Password sign-in
remains available.

## Configure the Google client

Create a **Web application** OAuth client in Google Cloud, configure its consent
screen and add the approved Google users as test users when the app is in
testing mode. Register the exact redirect URI
`http://127.0.0.1:5174/api/v1/auth/google/callback` for the loopback demo on
port 5174. If you use a different dashboard address, register its exact
`REACH_BROWSER_ORIGIN` plus `/api/v1/auth/google/callback`. The dashboard
must proxy `/api/v1` to FastAPI.

Set `REACH_GOOGLE_CLIENT_ID`, `REACH_GOOGLE_CLIENT_SECRET` and
`REACH_ENABLE_GOOGLE_SIGN_IN=true` in the private backend environment and
restart the API after migration. Leave Google disabled for a local instance
without a client. Do not add the secret or personal account addresses to Git.
Google consent-screen approval and REACH account-link approval are separate.

If Google is unavailable or cancelled, return to the password form. If a
linking attempt expires, open My profile and start again while the operator
approval is still valid. Revoke and reapprove a link to change the Google
account; a matching email address does not move an existing link.

## Approve or revoke a link

After migrating the local database, use the same interactive operator terminal
as for account administration. The command asks for the administrator password
and, for approval, the Google address through hidden prompts:

```powershell
uv run --locked python -m reach_api.manage google-approve coordinator --operator admin --minutes 30
uv run --locked python -m reach_api.manage google-cancel coordinator --operator admin
uv run --locked python -m reach_api.manage google-revoke coordinator --operator admin
```

Approval expires and is consumed on enrollment. The account owner signs in,
opens **My profile → Google sign-in**, confirms their REACH password and
chooses the approved Google account.
Use cancellation for a pending approval. Revocation removes a completed link
and ends all sessions for the affected REACH account. The account can still
sign in with its password.

## Verify without contacting Google

Run the browser journey from `backend` against disposable PostgreSQL:

```powershell
.\.venv\Scripts\python.exe tests/run_postgres.py .venv/Scripts/python.exe -m tests.run_browser --grep "synthetic Google identity"
```

The fixture signs synthetic identity tokens and supplies a test key set to
the real validation code. It does not approve real addresses or use Google
credentials. Live Google sign-in remains unverified until an authorised
operator configures a client and an approved user completes the flow.

Verification: 100 PostgreSQL tests, 106 dashboard tests and 15 Chromium
journeys passed. The focused Google tests and browser journey passed again
after tightening audience validation and improving callback and timeout
recovery. Lint, the production build and strict OpenSpec validation passed.
