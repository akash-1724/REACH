"""Recognize only the dedicated Compose test service. Never accept the development db."""
import os
from sqlalchemy.engine import URL, make_url


def isolated_service(url: URL) -> bool:
    raw = os.getenv("REACH_TEST_DATABASE_URL")
    return bool(raw and os.getenv("REACH_COMPOSE_TEST") == "1"
                and url == make_url(raw) and url.drivername == "postgresql+psycopg"
                and url.host == "testdb" and url.port == 5432 and url.database == "reach_test_suite"
                and url.username == "tester" and url.password and not url.query)
