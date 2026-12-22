#!/usr/bin/env bash
# Deploys the Folio API with Docker Compose (docker-compose.yml): builds the image and starts or
# replaces the container, which shares the server's network. Postgres (with pgvector) is the one
# already running on the server. Settings come from .env (copy .env.example to start).
#
#   ./deploy.sh           git pull, then build and start (or update) and wait until the API is healthy
#   ./deploy.sh --no-pull the same, with the code as it is (no git pull)
#   ./deploy.sh status    show the container and its health
#   ./deploy.sh logs      follow the API logs
#   ./deploy.sh stop      stop and remove the container (the image and model cache stay)
#
# .env needs DATABASE_URL, API_URL and BETTER_AUTH_SECRET. localhost in DATABASE_URL is the server.
# The API listens on PORT from .env (default 4100).
set -euo pipefail

cd "$(dirname "$0")"

say() { printf '\033[1m==>\033[0m %s\n' "$*"; }
die() {
  printf '\033[31merror:\033[0m %s\n' "$*" >&2
  exit 1
}

# Reads KEY from .env (the last line that sets it, without surrounding quotes or trailing spaces).
env_get() {
  awk -F= -v k="$1" '$1 == k { sub(/^[^=]*=/, ""); v = $0 } END { gsub(/[ \t\r]+$/, "", v); gsub(/^["\047]|["\047]$/, "", v); print v }' .env
}

check() {
  command -v docker >/dev/null || die "Docker is not installed."
  docker compose version >/dev/null 2>&1 || die "Docker Compose v2 is missing (the 'docker compose' command)."
  docker info >/dev/null 2>&1 || die "Docker is not running, or this user cannot use it."
  [ -f .env ] || die "No .env. Copy .env.example to .env and fill it in."
  local key
  for key in DATABASE_URL API_URL BETTER_AUTH_SECRET; do
    grep -qE "^${key}=.+" .env || die "Set $key in .env."
  done
  PORT="$(env_get PORT)"
  PORT="${PORT:-4100}"
  case "$PORT" in *[!0-9]*) die "PORT in .env must be a number." ;; esac
}

# Brings the checkout up to date. Fast-forward only: local commits or edits stop it instead of
# being merged or overwritten. (.env files are not tracked, so they are never touched.)
pull() {
  git rev-parse --is-inside-work-tree >/dev/null 2>&1 || die "Not a git checkout; use ./deploy.sh --no-pull."
  say "Pulling the latest code"
  git pull --ff-only || die "git pull failed (see above). Check 'git status', or deploy as is with ./deploy.sh --no-pull."
}

deploy() {
  check
  say "Deploying $(git log --oneline -1 2>/dev/null || echo "the code as it is")"
  say "Building and starting the Folio API (runs database migrations first)"
  if ! docker compose up -d --build --wait --wait-timeout 180; then
    docker compose ps
    docker compose logs --tail 60 api || true
    die "The API did not become healthy. See the logs above."
  fi
  docker image prune -f >/dev/null || true
  say "Folio API is running on port $PORT (health: http://localhost:$PORT/health)"
}

case "${1:-}" in
"")
  pull
  # Run the freshly pulled deploy.sh, in case the pull changed it.
  exec ./deploy.sh --no-pull
  ;;
--no-pull) deploy ;;
status) docker compose ps ;;
logs) docker compose logs -f --tail 100 api ;;
stop)
  docker compose down
  say "Stopped the Folio API"
  ;;
-h | --help | help) awk 'NR > 1 && /^#/ { sub(/^# ?/, ""); print; next } NR > 1 { exit }' "$0" ;;
*) die "Unknown command: $1 (see ./deploy.sh --help)" ;;
esac
