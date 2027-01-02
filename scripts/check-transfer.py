"""Populate only the isolated, empty test service for the restore rehearsal."""
import os
from alembic import command
from alembic.config import Config
from pydantic import SecretStr
from sqlalchemy.engine import make_url

from reach_api.persistence.database import database_engine
from tests.compose_database import isolated_service
from tests.test_android_sos import test_history
from tests.test_sos_intake import sos_setup

raw = os.environ["REACH_TEST_DATABASE_URL"]
url = make_url(raw)
if not isolated_service(url):
    raise SystemExit("Expected a disposable test database")
engine = database_engine(url)
with engine.begin() as connection:
    config = Config("alembic.ini")
    config.attributes["connection"] = connection
    command.upgrade(config, "head")
test_history(sos_setup.__wrapped__((engine, SecretStr(raw))))
engine.dispose()
