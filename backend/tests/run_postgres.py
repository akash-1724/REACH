"""Run a command against an ephemeral loopback-only PostgreSQL test instance."""

import json
import os
import secrets
import subprocess
import sys
import time
from uuid import uuid4


def main() -> int:
    if len(sys.argv) < 2:
        raise SystemExit("Usage: python tests/run_postgres.py <command> [args...]")
    suffix = uuid4().hex[:12]
    name = f"reach-auth-test-{suffix}"
    database = f"reach_test_{suffix}"
    password = secrets.token_urlsafe(32)
    child_env = dict(os.environ, POSTGRES_PASSWORD=password)
    try:
        subprocess.run(
            ["docker", "run", "--rm", "-d", "--name", name, "-p", "127.0.0.1::5432",
             "-e", "POSTGRES_PASSWORD", "-e", f"POSTGRES_DB={database}", "postgres:18"],
            env=child_env, check=True, stdout=subprocess.DEVNULL,
        )
        deadline = time.monotonic() + 45
        while time.monotonic() < deadline:
            ready = subprocess.run(
                ["docker", "exec", name, "pg_isready", "-h", "127.0.0.1", "-U", "postgres", "-d", database],
                stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
            )
            if ready.returncode == 0:
                break
            time.sleep(0.5)
        else:
            raise SystemExit("Disposable PostgreSQL instance did not become ready")
        raw = subprocess.check_output(["docker", "inspect", "--format", "{{json .NetworkSettings.Ports}}", name])
        bindings = json.loads(raw)["5432/tcp"]
        port = next(binding["HostPort"] for binding in bindings if binding["HostIp"] == "127.0.0.1")
        url = f"postgresql+psycopg://postgres:{password}@127.0.0.1:{port}/{database}"
        result = subprocess.run(sys.argv[1:], env=dict(os.environ, REACH_TEST_DATABASE_URL=url))
        return result.returncode
    finally:
        subprocess.run(["docker", "rm", "-f", name], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)


if __name__ == "__main__":
    raise SystemExit(main())
