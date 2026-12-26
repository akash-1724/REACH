from pydantic import SecretStr
from sqlalchemy import URL, create_engine, make_url
from sqlalchemy.engine import Engine
from sqlalchemy.exc import ArgumentError


def postgres_url(value: SecretStr | None) -> URL:
    try:
        url = make_url(value.get_secret_value()) if value is not None else None
    except (ArgumentError, ValueError):
        url = None
    if url is None or url.drivername != "postgresql+psycopg" or not url.database:
        raise ValueError("Configure REACH_DATABASE_URL with a PostgreSQL Psycopg database URL")
    return url


def database_engine(url: URL) -> Engine:
    return create_engine(
        url,
        connect_args={"connect_timeout": 3},
        pool_pre_ping=True,
        pool_timeout=3,
        hide_parameters=True,
    )
