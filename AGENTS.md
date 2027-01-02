# Working on REACH

Read docs/contributor-guide.md, docs/team-handoff.md, docs/team/docker-quickstart.md and the relevant OpenSpec artifacts before editing. Respect existing module ownership and parallel changes. Keep synthetic local development separate from deployment.

Use isolated Compose tests from docs/team/docker-maintenance.md for backend, dashboard and browser work. Do not assume host Python, PostgreSQL or Node. Use the native Android wrapper and a selected authorized device. Leave native development commands available until Docker acceptance is complete.

Never reset another contributor's changes, export credentials, attach tests to development volumes, publish LAN ports or delete volumes. Coordinate Alembic parents with the migration owner before making schema changes. Record evidence before ticking tasks and keep review and archive separate.
