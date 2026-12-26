import logging

import uvicorn
from pydantic import ValidationError

from reach_api.app import create_app
from reach_api.settings import Settings


def main() -> None:
    try:
        settings = Settings()
        app = create_app(settings)
    except ValidationError as exc:
        fields = ", ".join(".".join(map(str, item["loc"])) or "transport" for item in exc.errors())
        raise SystemExit(f"Invalid REACH configuration: {fields}") from None
    except ValueError:
        raise SystemExit("Invalid REACH database configuration") from None
    logging.basicConfig(level=logging.INFO, format="%(message)s")
    uvicorn.run(
        app,
        host=settings.bind_host,
        port=settings.bind_port,
        access_log=False,
        proxy_headers=False,
        server_header=False,
    )


if __name__ == "__main__":
    main()
