from collections.abc import Mapping

from fastapi import Request
from starlette.responses import JSONResponse


def error(
    request: Request,
    status: int,
    code: str,
    message: str,
    *,
    headers: Mapping[str, str] | None = None,
) -> JSONResponse:
    return JSONResponse(
        {"error": {"code": code, "message": message, "request_id": request.state.request_id}},
        status_code=status,
        headers={**(headers or {}), "Cache-Control": "no-store"},
    )


class ApiProblem(Exception):
    def __init__(self, status: int, code: str, message: str) -> None:
        self.status = status
        self.code = code
        self.message = message
        super().__init__(code)


class DatabaseUnavailable(Exception):
    """The application has no usable identity database configured."""
