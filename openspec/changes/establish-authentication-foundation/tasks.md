# Tasks

**Functional authentication milestone: complete (2026-12-26, local date).** Sections 1–4 are complete for loopback and synthetic data only. Section 5 is intentionally the lowest implementation priority: its four unchecked tasks do not gate further functional development, but do gate LAN/production release and completion of this change.

## 1. Backend foundation

- [x] 1.1 Scaffold `backend/` with uv, FastAPI, Pydantic settings, and separated routing, identity and persistence modules. Verify `uv sync`, service startup, `/api/v1` routing, and Pytest cases for safe validation errors and request-correlated logging.
- [x] 1.2 Configure SQLAlchemy/Psycopg and Alembic for accounts, bootstrap state, sessions, throttle counters and identity audit. Verify upgrade, downgrade and re-upgrade on an isolated PostgreSQL test database and that no default account is created.
- [x] 1.3 Implement liveness, readiness and safe 503 behavior; test with PostgreSQL available and unavailable. Add a secret-free `.env.example` and verify the README settings, startup, migration and isolated Pytest setup commands against a fresh database.
- [x] 1.4 Enforce and test a loopback-only backend and browser origin regardless of scheme during the functional milestone; keep forwarded headers disabled, and document the synthetic-data-only boundary.

## 2. Account, session and authorization services

- [x] 2.1 Implement immutable UUIDs, normalized unique usernames, Argon2id hashing, initial bootstrap, and restricted commands for provisioning, role changes and deactivation. Document secure provisioning commands; verify duplicates, concurrent bootstrap, recognized roles, rejection of unauthorized operators and absence of public privilege assignment in Pytest.
- [x] 2.2 Implement password login, bounded input fields, opaque session cookies, digest-only storage, independent timeouts, and exact Origin checks for browser mutations. Verify success, generic invalid and disabled responses, cookie settings, invalid Origin, and both expiry paths with backend tests.
- [x] 2.3 Implement logout, password change and transactional account-wide revocation on password, permission or status changes. Verify prior cookies fail after each event, and cover concurrent login versus security mutation in isolated PostgreSQL tests.
- [x] 2.4 Implement reusable principal and permission dependencies, the current-user endpoint, and a read-only administrator check. Verify directly that current grants control access and that unauthenticated, unprivileged and granted callers receive 401, 403 and 200 respectively.

## 3. Existing dashboard integration

- [x] 3.1 Adapt `dashboard/src/reach/sign-in.tsx` using React Hook Form, Zod and compatible shadcn/ui components; verify validation, accessible feedback, password visibility and pending submission with Vitest and preserve the existing dashboard build.
- [x] 3.2 Wire the real `/api/v1` auth endpoints through the Vite proxy and protect dashboard routes from `dashboard/src/main.tsx`. Show identity, grants and logout in the minimal view; preserve but do not mount operational previews there. Remove prototype auth/plugin and provisioning entry points and update README commands. Verify redirects, unavailable service retry, logout failure handling and no protected content on session-check failure.
- [x] 3.3 Add Playwright against the actual API and isolated PostgreSQL for protected deep links, invalid and valid login, refresh, permission-aware UI, logout and revoked-session rejection, and API outage. Document and run the frontend test and browser test commands.

## 4. Integrated verification

- [x] 4.1 Follow the README on loopback with synthetic accounts and an isolated PostgreSQL database; verify migrations, readiness, bootstrap, frontend build, login, identity restoration, 401/403 enforcement and logout. Run Pytest, Vitest and Playwright and record milestone progress in the README.

### Verification evidence — 2026-12-26

- **26 PostgreSQL-backed Pytest tests:** migration round trip, health and safe errors, restricted provisioning, current permissions, session lifecycle and expiry, revocation including an observed concurrent PostgreSQL row-lock wait, and fresh grants after demotion. No skips; one dependency deprecation warning.
- **7 Vitest tests:** sign-in validation, Unicode password length, password visibility, pending submission, route and service states, and failed logout handling.
- **2 Chromium Playwright tests:** real Vite/FastAPI/PostgreSQL sign-in, Unicode password at the limit, protected deep link, refresh, permissions, logout, revoked-cookie rejection and simulated connection failure followed by a live retry.
- **Separate restart smoke check (not included in the 35 tests):** stopped the actual FastAPI process while Vite and PostgreSQL stayed running; the dashboard withheld protected content, then retry restored the same administrator session and administrator API access after FastAPI restarted.
- Dashboard production typecheck/build and strict OpenSpec validation passed. See the [README](../../../README.md) for scope and limits; the rerun used existing local dependencies.

## 5. Deferred final security phase (lowest priority; gates deployment and change completion)

- [ ] 5.1 Add and test the pre-login and authenticated CSRF token protocol and shared username/source throttling; cover missing/invalid tokens, untrusted origins, exhausted budgets, and retry behavior. Document both controls.
- [ ] 5.2 Implement attributable, versioned identity audit events and rejected login logging; verify required fields, transaction behavior, and absence of passwords, hashes, raw session tokens and CSRF secrets. Document the identity audit and verify REACH-REQ-78's identity subset.
- [ ] 5.3 Document and verify same-origin HTTPS, trusted proxies, encrypted PostgreSQL identity storage and encrypted backups, separate key custody, and rejection of insecure non-loopback configuration. Obtain operator evidence for encryption at rest, including BitLocker verification where applicable; keep this unchecked until verified (REACH-REQ-77).
- [ ] 5.4 Smoke-test HTTPS login and cookie attributes, current-user checks, 401/403 enforcement, and logout on the documented LAN topology. Record evidence and remaining SRS/SDD requirements in the README before enabling non-loopback deployment.
