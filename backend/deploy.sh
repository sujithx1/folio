#!/usr/bin/env bash
# Builds the Folio API as a Docker image and runs it as a container.
# Postgres (with pgvector), the frontend and HTTPS are up to you.
#
#   ./deploy.sh           build the image and start (or replace) the API container
#   ./deploy.sh status    show the container
#   ./deploy.sh logs      follow the API logs
#   ./deploy.sh stop      stop and remove the container (the image and model cache stay)
#
# Settings come from an env file, .env.production by default (copy .env.example to start).
# Needs DATABASE_URL, API_URL and BETTER_AUTH_SECRET; see .env.example for the rest.
# WEB_URL is optional: left empty, any website may call the API (CORS "*").
# PORT in the env file is the port the API listens on, inside and outside the container (default 4100).
# Postgres on this same machine is reachable from the container as host.docker.internal.
#
# Optional overrides:
#   ENV_FILE=.env.staging   another env file
#   BIND=127.0.0.1          host address to listen on; 0.0.0.0 makes it reachable from outside
#   NAME=folio-api          container and image name
set -euo pipefail

cd "$(dirname "$0")"
ENV_FILE="${ENV_FILE:-.env.production}"
BIND="${BIND:-127.0.0.1}"
NAME="${NAME:-folio-api}"

say() { printf '\033[1m==>\033[0m %s\n' "$*"; }
die() {
  printf '\033[31merror:\033[0m %s\n' "$*" >&2
  exit 1
}

check_docker() {
  command -v docker >/dev/null || die "Docker is not installed."
  docker info >/dev/null 2>&1 || die "Docker is not running, or this user cannot use it."
}

check_env() {
  [ -f "$ENV_FILE" ] || die "No $ENV_FILE. Copy .env.example to $ENV_FILE and fill it in."
  local key
  for key in DATABASE_URL API_URL BETTER_AUTH_SECRET; do
    grep -qE "^${key}=.+" "$ENV_FILE" || die "Set $key in $ENV_FILE."
  done
  # The port the API listens on comes from the env file, like the rest of its settings.
  PORT="$(env_get PORT)"
  PORT="${PORT:-4100}"
  case "$PORT" in '' | *[!0-9]*) die "PORT in $ENV_FILE must be a number." ;; esac
}

# Reads KEY from the env file (the last line that sets it, without surrounding quotes).
env_get() {
  awk -F= -v k="$1" '$1 == k { sub(/^[^=]*=/, ""); v = $0 } END { gsub(/[ \t\r]+$/, "", v); gsub(/^["\047]|["\047]$/, "", v); print v }' "$ENV_FILE"
}

# Healthy once migrations have run, the server answers and it can reach the database.
wait_healthy() {
  local i
  for i in $(seq 1 60); do
    if docker exec "$NAME" bun -e "fetch('http://localhost:$PORT/health').then(r => r.json()).then(b => process.exit(b.db === 'ok' ? 0 : 1)).catch(() => process.exit(1))" >/dev/null 2>&1; then
      return 0
    fi
    # Stopped, or crashed and restarted by Docker: no point waiting longer.
    [ "$(docker inspect -f '{{.State.Running}} {{.RestartCount}}' "$NAME" 2>/dev/null)" = "true 0" ] || return 1
    sleep 2
  done
  return 1
}

run_container() {
  docker rm -f "$NAME" >/dev/null 2>&1 || true
  docker run -d \
    --name "$NAME" \
    --restart unless-stopped \
    --env-file "$ENV_FILE" \
    -e NODE_ENV=production \
    -p "$BIND:$PORT:$PORT" \
    --add-host=host.docker.internal:host-gateway \
    -v "$NAME-models:/app/.cache" \
    "$1" >/dev/null
}

deploy() {
  check_docker
  check_env

  local version previous
  version="$(git rev-parse --short HEAD 2>/dev/null || date +%Y%m%d%H%M%S)"
  previous="$(docker inspect -f '{{.Config.Image}}' "$NAME" 2>/dev/null || true)"

  say "Building $NAME:$version"
  docker build --pull -t "$NAME:$version" -t "$NAME:latest" .

  say "Starting $NAME:$version on $BIND:$PORT"
  run_container "$NAME:$version"

  say "Waiting for the API (runs database migrations first)"
  if ! wait_healthy; then
    docker logs --tail 60 "$NAME" 2>&1 || true
    if [ -n "$previous" ] && [ "$previous" != "$NAME:$version" ]; then
      say "Rolling back to $previous"
      run_container "$previous"
      wait_healthy && say "The previous version is running again." || say "The previous version did not start either."
    else
      docker rm -f "$NAME" >/dev/null 2>&1 || true
    fi
    die "$NAME:$version did not become healthy. See the logs above."
  fi

  docker image prune -f >/dev/null || true
  say "Folio API $version is running at http://$BIND:$PORT"
}

case "${1:-}" in
"") deploy ;;
status) docker ps -a --filter "name=^${NAME}$" ;;
logs) docker logs -f --tail 100 "$NAME" ;;
stop)
  docker rm -f "$NAME" >/dev/null
  say "Stopped $NAME"
  ;;
-h | --help | help) awk 'NR > 1 && /^#/ { sub(/^# ?/, ""); print; next } NR > 1 { exit }' "$0" ;;
*) die "Unknown command: $1 (see ./deploy.sh --help)" ;;
esac
