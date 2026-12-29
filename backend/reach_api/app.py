import asyncio
import json
import logging
from contextlib import asynccontextmanager
from time import monotonic
from uuid import uuid4

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from sqlalchemy.exc import InterfaceError, OperationalError, TimeoutError as PoolTimeoutError
from starlette.exceptions import HTTPException
from starlette.responses import JSONResponse

from reach_api.followups import run_evaluator
from reach_api.http.errors import ApiProblem, DatabaseUnavailable, error
from reach_api.http.router import router
from reach_api.persistence.database import database_engine, postgres_url
from reach_api.settings import Settings

logger = logging.getLogger("reach.http")


def create_app(settings: Settings | None = None) -> FastAPI:
    config = settings if settings is not None else Settings()
    url = postgres_url(config.database_url) if config.database_url is not None else None

    @asynccontextmanager
    async def lifespan(app: FastAPI):
        engine = database_engine(url) if url is not None else None
        app.state.engine = engine
        stop = asyncio.Event()
        evaluator = None
        if engine is not None and config.followup_sweep_seconds:
            evaluator = asyncio.create_task(run_evaluator(engine, config.followup_sweep_seconds, stop))
        try:
            yield
        finally:
            if evaluator is not None:
                stop.set()
                await evaluator
            if engine is not None:
                engine.dispose()

    app = FastAPI(docs_url=None, redoc_url=None, openapi_url=None, redirect_slashes=False, lifespan=lifespan)
    app.state.settings = config
    app.state.engine = None

    @app.middleware("http")
    async def correlate(request: Request, call_next):
        request.state.request_id = uuid4().hex
        started = monotonic()
        try:
            response = await call_next(request)
        except (DatabaseUnavailable, InterfaceError, OperationalError, PoolTimeoutError):
            response = error(request, 503, "service_unavailable", "The service is temporarily unavailable.")
        except Exception:
            # Exception messages and tracebacks can contain submitted inputs or DSNs.
            response = error(request, 500, "internal_error", "The request could not be completed.")
        response.headers["X-Request-ID"] = request.state.request_id
        logger.log(
            logging.ERROR if response.status_code >= 500 else logging.INFO,
            json.dumps({
                "event": "http.request",
                "request_id": request.state.request_id,
                "status": response.status_code,
                "duration_ms": round((monotonic() - started) * 1000, 2),
            }),
        )
        return response

    @app.exception_handler(ApiProblem)
    async def api_problem(request: Request, exc: ApiProblem) -> JSONResponse:
        return error(request, exc.status, exc.code, exc.message)

    @app.exception_handler(RequestValidationError)
    async def validation_error(request: Request, _exc: RequestValidationError) -> JSONResponse:
        return error(request, 422, "invalid_request", "The request input is invalid.")

    @app.exception_handler(HTTPException)
    async def http_error(request: Request, exc: HTTPException) -> JSONResponse:
        code, message = {
            404: ("not_found", "The requested endpoint was not found."),
            405: ("method_not_allowed", "The method is not allowed."),
        }.get(exc.status_code, ("request_failed", "The request could not be completed."))
        headers = {"Allow": exc.headers["Allow"]} if exc.headers and "Allow" in exc.headers else None
        return error(request, exc.status_code, code, message, headers=headers)

    app.include_router(router)
    return app
