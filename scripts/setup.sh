#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
umask 077
case "$(docker context inspect --format '{{.Endpoints.docker.Host}}')" in
  unix://*) test -z "${DOCKER_HOST:-}" || exit 1 ;;
  *) echo 'Select a local Docker context.' >&2; exit 1 ;;
esac
test "$(docker info --format '{{.OSType}}')" = linux
docker compose version
if [ ! -e .env ]; then
  ( set -C
    project=$(openssl rand -hex 6)
    secret=$(openssl rand -hex 32)
    sed -e "s/^COMPOSE_PROJECT_NAME=$/COMPOSE_PROJECT_NAME=reach$project/" \
        -e "s/^POSTGRES_PASSWORD=$/POSTGRES_PASSWORD=$secret/" .env.example > .env
  )
fi
# Refuse partial files instead of replacing unknown settings.
while IFS='=' read -r key rest; do
  case "$key" in ''|'#'*) continue ;; esac
  grep -q "^$key=" .env || { echo "Missing $key in .env"; exit 1; }
  if printenv "$key" >/dev/null; then echo "Unset shell override $key"; exit 1; fi
done < .env.example
grep -Eq '^COMPOSE_PROJECT_NAME=reach[a-z0-9]{12}$' .env
grep -Eq '^POSTGRES_PASSWORD=[a-zA-Z0-9_.-]{32,}$' .env
dc() { docker compose --env-file .env -f compose.yaml "$@"; }
dc config -q
mkdir -p .reach
mkdir .reach/start.lock || { echo 'Check for another start operation.'; exit 1; }
trap 'rmdir .reach/start.lock' EXIT
dc build api migrate web
dc stop api web
dc up -d --wait db
dc run --rm --no-deps migrate
dc up -d --no-deps --wait api
if [ "${1:-full}" = full ]; then
  dc up -d --no-deps --wait web
  echo "Open http://$(dc port web 5173)"
fi
dc ps
