# Backend Foundation Delta

## Purpose

Provide a versioned, observable service that can be deployed and verified without exposing identity data or relying on mock authentication.

Delivery note: develop and test the API with synthetic data on loopback only. Production/LAN deployment hardening, encrypted-storage and backup verification (including BitLocker where applicable), and key-custody evidence are final-phase release gates, not functional-development gates.

## ADDED Requirements

### Requirement: Versioned API and safe errors

The service SHALL expose application endpoints under `/api/v1` and return a consistent error envelope with a stable code, safe message, and request identifier. It SHALL emit structured, request-correlated logs without exposing authentication secrets or internal error details to clients.

#### Scenario: Malformed API request

- **GIVEN** a running API
- **WHEN** a malformed input is sent to a versioned endpoint
- **THEN** it receives a structured 4xx response with a request identifier and no reflected credentials, stack trace, or database internals.

### Requirement: Health and dependency unavailability

The service SHALL provide process liveness and PostgreSQL readiness endpoints. Authentication and protected actions SHALL fail closed with a safe 503 when required identity persistence is unavailable. The dashboard SHALL present a retryable service error for unavailable API responses or network failures without assuming sign-in state.

#### Scenario: PostgreSQL outage

- **GIVEN** the API is running but PostgreSQL cannot be reached
- **WHEN** liveness, readiness, and a valid login are requested
- **THEN** liveness stays healthy, readiness and login return 503, and no session is issued.

#### Scenario: API is unreachable from the dashboard

- **GIVEN** the dashboard loads but cannot reach the API
- **WHEN** a user attempts sign-in or refreshes a protected route
- **THEN** a retryable service error is shown and protected content is not displayed.

#### Scenario: Retry after API recovery on loopback

- **GIVEN** a signed-in browser with an unexpired session in PostgreSQL and a retryable error while FastAPI is stopped
- **WHEN** FastAPI restarts against the same database and the user retries
- **THEN** the dashboard checks identity with the service and restores the same session and current grants without asking for credentials again.

### Requirement: Reproducible deployment configuration

The project SHALL document environment settings, migration and startup commands, and provide an example environment file with no real secrets. Configured migrations SHALL create the required schema on a fresh PostgreSQL database without generating default credentials.

#### Scenario: Fresh install

- **GIVEN** an empty PostgreSQL database and valid environment configuration
- **WHEN** an operator runs documented migrations and starts the service
- **THEN** the readiness check succeeds and no default account exists.

### Requirement: Identity data protection

For REACH-REQ-77, production and LAN deployments SHALL require HTTPS for browser identity traffic, encrypted storage and backups for identity data, and separate protection for keys. Any insecure development mode SHALL be explicit and restricted to loopback.

#### Scenario: LAN and production configuration review in the final phase

- **GIVEN** a documented and configured LAN or production deployment
- **WHEN** an operator verifies the browser-facing endpoint, identity database volume, backup destination, and key storage
- **THEN** browser authentication is available only via HTTPS, identity storage and backups are encrypted, and keys are protected separately from the database and backups.

#### Scenario: Loopback exception cannot be exposed on LAN

- **GIVEN** insecure local development mode is explicitly enabled
- **WHEN** a non-loopback bind address or browser origin is configured
- **THEN** configuration is rejected and insecure authentication is not made available on the LAN.
