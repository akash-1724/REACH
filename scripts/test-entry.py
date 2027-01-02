"""Check isolation before a Compose job can create schemas or synthetic identities."""
import os
import sys
from sqlalchemy import create_engine, inspect
from sqlalchemy.engine import make_url
from tests.compose_database import isolated_service

raw = os.environ["REACH_TEST_DATABASE_URL"]
url = make_url(raw)
if not isolated_service(url):
    raise SystemExit("Expected the private Compose testdb service.")
engine = create_engine(url)
try:
    with engine.connect() as connection:
        inspector = inspect(connection)
        if inspector.get_table_names(schema="public") or set(inspector.get_schema_names()) - {
            "public", "information_schema", "pg_catalog"
        }:
            raise SystemExit("Expected an empty test database. Use a fresh test project.")
finally:
    engine.dispose()
os.execvp(sys.argv[1], sys.argv[1:])
