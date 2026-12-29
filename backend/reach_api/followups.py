"""Background PostgreSQL deadline evaluator, independent of browser sessions."""

import asyncio
import logging
from datetime import UTC, datetime

from sqlalchemy import select
from sqlalchemy.engine import Engine
from sqlalchemy.orm import Session

from reach_api.coordination import lock_scope
from reach_api.coordination_actions import sweep
from reach_api.persistence.models import RecordScope

logger = logging.getLogger("reach.followups")


def evaluate_due(engine: Engine, now: datetime | None = None) -> None:
    """Catch up at startup and on each tick. Busy scopes retry on the next tick."""
    with Session(engine) as db:
        scopes = db.scalars(select(RecordScope.id).order_by(RecordScope.id)).all()
    for scope_id in scopes:
        try:
            with Session(engine) as db, db.begin():
                if lock_scope(db, scope_id, skip_locked=True):
                    sweep(db, scope_id, now if now is not None else datetime.now(UTC))
        except Exception:
            # Exceptions may contain submitted inputs or credentials.
            logger.error("followups.scope_sweep_failed")


async def run_evaluator(engine: Engine, cadence_seconds: int, stop: asyncio.Event) -> None:
    while not stop.is_set():
        try:
            await asyncio.to_thread(evaluate_due, engine)
        except Exception:
            logger.error("followups.sweep_failed")
        try:
            await asyncio.wait_for(stop.wait(), timeout=cadence_seconds)
        except TimeoutError:
            continue
