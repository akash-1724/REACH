from alembic import context

from reach_api.persistence import coordination  # noqa: F401 — register coordinator tables
from reach_api.persistence import google_auth  # noqa: F401 — register Google sign-in tables
from reach_api.persistence.database import database_engine, postgres_url
from reach_api.persistence.models import Base
from reach_api.settings import Settings


def migrate() -> None:
    configured_connection = context.config.attributes.get("connection")
    if configured_connection is not None:
        context.configure(connection=configured_connection, target_metadata=Base.metadata)
        with context.begin_transaction():
            context.run_migrations()
        return

    url = postgres_url(Settings().database_url)
    if context.is_offline_mode():
        context.configure(url=url, target_metadata=Base.metadata, literal_binds=True)
        with context.begin_transaction():
            context.run_migrations()
        return

    engine = database_engine(url)
    try:
        with engine.connect() as connection:
            context.configure(connection=connection, target_metadata=Base.metadata)
            with context.begin_transaction():
                context.run_migrations()
    finally:
        engine.dispose()


migrate()
