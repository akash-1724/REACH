"""Container-only startup. Native transport settings keep their loopback defaults."""
import sys
from alembic import command
from alembic.config import Config
from alembic.runtime.migration import MigrationContext
from alembic.script import ScriptDirectory
from sqlalchemy import text
from reach_api.persistence.database import database_engine, postgres_url
from reach_api.settings import Settings


def migrate():
    config = Config("alembic.ini")
    graph = ScriptDirectory.from_config(config)
    heads = graph.get_heads()
    if len(heads) != 1:
        raise SystemExit(f"Expected one head, found {heads}. Ask the migration owner to reconcile branches.")
    engine = database_engine(postgres_url(Settings().database_url))
    with engine.begin() as connection:
        if not connection.scalar(text("SELECT pg_try_advisory_xact_lock(72943011)")):
            raise SystemExit("Migration already running. Wait and restart.")
        context = MigrationContext.configure(connection)
        current = context.get_current_heads()
        known = {item.revision for item in graph.walk_revisions()}
        if len(current) > 1 or not set(current) <= known:
            raise SystemExit(f"Unrecognized database revisions {current}. Restore matching sources. Do not downgrade.")
        config.attributes["connection"] = connection
        command.upgrade(config, "head")
        if list(context.get_current_heads()) != heads:
            raise SystemExit("Migration did not reach the expected head.")
    print("Verified schema", heads[0])


if __name__ == "__main__":
    if sys.argv[1:] == ["migrate"]:
        migrate()
    elif sys.argv[1:] == ["serve"]:
        import uvicorn
        Settings()
        uvicorn.run("reach_api.app:create_app", factory=True, host="0.0.0.0", port=8000,
                    proxy_headers=False, access_log=False, server_header=False,
                    reload=True, reload_dirs=["reach_api"])
    else:
        raise SystemExit("Choose migrate or serve")
