# Proposal

## Why

Four contributors need independent local data and the same tested runtime after a GitHub Desktop pull. Today native Python, Node, PostgreSQL and host-driven test containers each require separate setup. A changed migration or proxy setting can leave a running dashboard connected to the wrong schema or origin.

## What Changes

- Offer a guided Windows setup, daily launcher and equivalent Linux and macOS Compose workflow for Linux containers. Keep native development available.
- Gate startup on one serialized schema upgrade and live readiness. Preserve each clone’s database through rebuilds and support verified backup, optional import and recovery.
- Connect browser and native Android clients through explicit loopback ports. Keep private configuration local and run optional checks in isolated environments.

## Capabilities

### New Capabilities

- `local-development` covers onboarding, runtime isolation, service lifecycle, connectivity, developer data and repeatable testing.

### Modified Capabilities

None. Existing authentication, coordination, verification, alerts and Android contracts remain in force.

## Impact

Future edits span root Compose and launcher files, scripts, build contexts, scoped backend and Vite configuration, test runners, documentation and agent guidance. No API, database revision, production deployment or Android business change is proposed. Review the internal listener exception in design.md before implementation.
