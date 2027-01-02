FROM node:26-bookworm-slim@sha256:91800df00693b328158b9ed5ed77eb28d63afdba500fed37789eed57dc17e214 AS web
WORKDIR /app/dashboard
COPY dashboard/package*.json ./
RUN --mount=type=cache,target=/root/.npm npm ci --engine-strict --no-fund --no-audit && chown node:node . node_modules
COPY --chown=node:node dashboard/ ./
USER node
CMD ["npm","run","dev"]

FROM python:3.14-slim-bookworm@sha256:4d84f2ac464feeb211ba2fdc3e8766446938404b01ab71b16171404119d20b85 AS api
COPY --from=ghcr.io/astral-sh/uv@sha256:63f073253f2826c7776cfd6072c08003422c4ada0ed87c7edc734ad2358f2c7f /uv /bin/uv
ENV UV_PROJECT_ENVIRONMENT=/opt/venv PATH="/opt/venv/bin:$PATH" PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1
WORKDIR /app/backend
COPY backend/pyproject.toml backend/uv.lock ./
RUN --mount=type=cache,target=/root/.cache/uv uv sync --locked --no-dev --no-python-downloads && useradd -m reach && chown reach .
COPY backend/alembic.ini scripts/container.py ./
COPY backend/migrations migrations
COPY backend/reach_api reach_api
USER reach
CMD ["python","container.py","serve"]

FROM api AS backend-test
USER root
RUN --mount=type=cache,target=/root/.cache/uv uv sync --locked --no-python-downloads
COPY backend/tests tests
COPY scripts/test-entry.py ./
USER reach
ENTRYPOINT ["python","test-entry.py"]
CMD ["python","-m","pytest"]

FROM backend-test AS browser-test
USER root
RUN apt-get update && apt-get install -y --no-install-recommends libatomic1 libstdc++6 && rm -rf /var/lib/apt/lists/*
COPY --from=web /usr/local/bin/node /usr/local/bin/node
COPY --from=web --chown=reach /app/dashboard /app/dashboard
ENV PLAYWRIGHT_BROWSERS_PATH=/opt/browsers
RUN cd ../dashboard && node node_modules/playwright/cli.js install --with-deps chromium --only-shell && rm -rf /var/lib/apt/lists/*
USER reach
CMD ["python","-m","tests.run_browser"]
