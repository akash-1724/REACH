# Spec Delta

## Purpose

Give each contributor a reproducible, private development environment with recoverable data.

## ADDED Requirements

### Requirement: Repeatable onboarding
Setup SHALL support a GitHub Desktop clone without host Python, Node or PostgreSQL, validate prerequisites and generate only missing private settings with unique secrets.

#### Scenario: Clean machine
- **WHEN** the user launches Setup-REACH.bat from a path containing spaces
- **THEN** it checks Docker Desktop, local Linux Engine, Compose features, virtualization, WSL where applicable, disk and ports before building
- **AND** after readiness it offers secure administrator bootstrap and explains optional role and synthetic scope provisioning without seeding operational data

#### Scenario: Repeated setup or missing values
- **WHEN** setup finds existing configuration or incomplete settings
- **THEN** it preserves current secrets and data, identifies missing keys without values and requests consent for repairs

#### Scenario: Blocked startup
- **WHEN** a prerequisite fails or another application owns a required port
- **THEN** setup explains remediation without changing machine policies, killing processes or reporting success

### Requirement: Safe service lifecycle
The launcher and equivalent portable workflow SHALL support full, API-only and Android modes, status, logs, tests, backup, restart, stop and exit without starting unrelated tools.

#### Scenario: Ordered start
- **WHEN** a contributor starts or restarts after pulling changes
- **THEN** PostgreSQL becomes healthy before serialized migration, the verified single head precedes API startup and API readiness precedes dashboard startup
- **AND** only ready services are advertised and only full interactive mode opens a browser

#### Scenario: Divergent schema or competing launch
- **WHEN** a lock cannot be acquired, revisions conflict, the database is ahead or migration fails
- **THEN** dependent startup stops with actionable diagnostics and no automatic downgrade or new revision

#### Scenario: Interrupted service
- **WHEN** the API or database becomes unavailable and later returns
- **THEN** checks show degraded status until readiness returns and existing records survive recovery

### Requirement: Private client connectivity
Host publications SHALL be loopback-only with configurable ports. Native guards, exact origins, cookies, permissions, synthetic restrictions and optional Google sign-in SHALL remain enforced.

#### Scenario: Browser routing
- **WHEN** a user opens the default dashboard on 127.0.0.1 port 5173
- **THEN** the server proxies relative API requests to api port 8000, sessions restore and logout invalidates access
- **AND** unexpected origins fail and Google redirects use only the configured browser origin and callback path when enabled

#### Scenario: Unsafe override
- **WHEN** a merged configuration exposes a wildcard port or unapproved proxy destination
- **THEN** startup refuses it and explains the supported loopback configuration

#### Scenario: Native device connection
- **WHEN** multiple devices are attached
- **THEN** the helper requires selection, verifies host and device readiness with the matching debug origin and serial-specific reverse, preserves foreign mappings and explains offline or unauthorized states

### Requirement: Durable development data
PostgreSQL 18 SHALL retain independent per-project data through normal lifecycle operations with no default database publication or automatic import.

#### Scenario: Database client opt-in
- **WHEN** the developer selects the database access override
- **THEN** the existing database is reachable only through a loopback host port and disabling access retains its data

#### Scenario: Backup and import
- **WHEN** a user requests backup or explicitly opts into native data transfer
- **THEN** a timestamped private dump is checked and restoration is verified separately against source revisions and related records including SOS receipts
- **AND** failed verification prevents replacement and destructive actions require explicit confirmation

### Requirement: Isolated edit and test workflows
Source edits SHALL reload without rebuilding, dependency changes SHALL trigger reproducible rebuilds, and optional test jobs SHALL remain separate from developer state.

#### Scenario: Editing and pulling
- **WHEN** a developer edits Python or dashboard source and later pulls a lockfile change
- **THEN** reload and HMR reflect edits, restart refreshes affected dependencies and host dependency directories stay untouched

#### Scenario: Regression failure
- **WHEN** a migration, PostgreSQL pytest, frontend check, production build or Chromium case fails
- **THEN** the selected job returns failure with diagnostics and cannot access persistent developer data or the Docker socket

#### Scenario: Lightweight daily use
- **WHEN** standard mode starts
- **THEN** no test runner, emulator, ML model download or simulation runs and only database, API and dashboard remain running
