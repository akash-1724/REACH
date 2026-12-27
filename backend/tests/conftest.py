import os
from pathlib import Path
from uuid import uuid4

import pytest
from alembic import command
from alembic.config import Config
from pydantic import SecretStr
from sqlalchemy.schema import CreateSchema, DropSchema

from reach_api.persistence.database import database_engine, postgres_url


@pytest.fixture
def migrated_db():
    raw = os.getenv("REACH_TEST_DATABASE_URL")
    if not raw:
        pytest.skip("REACH_TEST_DATABASE_URL is not configured")
    url = postgres_url(SecretStr(raw))
    if not (url.database or "").startswith("reach_test_"):
        pytest.fail("requires a dedicated test database named reach_test_*")
    schema = f"suite_{uuid4().hex}"
    admin_engine = database_engine(url)
    scoped_url = url.update_query_dict({"options": f"-csearch_path={schema}"})
    engine = database_engine(scoped_url)
    created = False
    try:
        with admin_engine.begin() as connection:
            connection.execute(CreateSchema(schema))
        created = True
        with engine.begin() as connection:
            config = Config(str(Path(__file__).resolve().parents[1] / "alembic.ini"))
            config.attributes["connection"] = connection
            command.upgrade(config, "head")
        yield engine, SecretStr(scoped_url.render_as_string(hide_password=False))
    finally:
        engine.dispose()
        try:
            if created:
                with admin_engine.begin() as connection:
                    connection.execute(DropSchema(schema, cascade=True))
        finally:
            admin_engine.dispose()
