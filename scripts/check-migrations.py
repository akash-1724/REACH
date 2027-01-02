"""Run only in an isolated backend-test job through the test launcher."""
import os
import subprocess
import sys
from pathlib import Path
from tempfile import TemporaryDirectory
from shutil import copytree

from sqlalchemy import create_engine, text
from sqlalchemy.engine import make_url

url = make_url(os.environ["REACH_TEST_DATABASE_URL"])
if (url.host, url.database, url.username) != ("testdb", "reach_test_suite", "tester"):
    raise SystemExit("Expected a disposable Compose test database")
engine = create_engine(url)
root = Path.cwd()
with TemporaryDirectory() as folder:
    dest = Path(folder)
    copytree("migrations", dest / "migrations")
    (dest / "alembic.ini").write_bytes(Path("alembic.ini").read_bytes())

    def run(expected):
        result = subprocess.run(
            [sys.executable, str(root / "container.py"), "migrate"],
            cwd=dest, timeout=60, capture_output=True, text=True,
            env=dict(os.environ, REACH_DATABASE_URL=os.environ["REACH_TEST_DATABASE_URL"]),
        )
        assert (result.returncode == 0) == (expected == "Verified schema"), expected
        assert expected in result.stdout + result.stderr, expected

    run("Verified schema")
    run("Verified schema")
    with engine.begin() as db:
        db.execute(text("SELECT pg_advisory_xact_lock(72943011)"))
        run("Migration already running")
    with engine.connect() as db:
        head = db.scalar(text("SELECT version_num FROM alembic_version"))
    extra = dest / "migrations/versions/conflict.py"
    extra.write_text("revision='probe'\ndown_revision=None\n")
    run("Expected one head")
    extra.write_text(f"revision='probe'\ndown_revision='{head}'\ndef upgrade(): raise RuntimeError('upgrade failed')\n")
    run("upgrade failed")
    with engine.begin() as db:
        assert db.scalar(text("SELECT version_num FROM alembic_version")) == head
        db.execute(text("UPDATE alembic_version SET version_num='future_probe'"))
    run("Unrecognized database revisions")
    print("Migration checks passed")
