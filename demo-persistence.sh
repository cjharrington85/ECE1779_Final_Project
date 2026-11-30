#!/usr/bin/env bash
# ~25s demo: data survives the Postgres container being destroyed.
# Uses the local docker-compose.yml (named volume `pgdata`).
# Pre-warm once before presenting:  ./demo-persistence.sh warmup
set -euo pipefail
cd "$(dirname "$0")"

[ -f secrets/db_password.txt ] || echo devpassword > secrets/db_password.txt
sql() { docker compose exec -T db psql -U taskapp -d taskapp -tA -c "$1"; }
say() { printf '\n\033[1;36m== %s\033[0m\n' "$1"; }
wait_db() { until docker compose exec -T db pg_isready -U taskapp -d taskapp -q 2>/dev/null; do sleep 0.5; done; }

if [ "${1:-}" = "warmup" ]; then   # pull image + init schema ahead of time
  docker compose up -d db && wait_db && echo "warm. run ./demo-persistence.sh"
  exit 0
fi

say "1. Start DB (named volume: pgdata)"
docker compose up -d db >/dev/null && wait_db

say "2. Write data: create a team"
TEAM="Demo Team $(date +%H:%M:%S)"
sql "INSERT INTO teams (name) VALUES ('$TEAM');"
sql "SELECT id, name FROM teams ORDER BY id DESC LIMIT 1;"

say "3. DESTROY the container (docker compose rm -sf db)"
docker compose rm -sf db >/dev/null
docker ps -a --filter name=db --format 'containers left: {{.Names}}' | grep -c . || true

say "4. Brand-new container, same volume"
docker compose up -d db >/dev/null && wait_db

say "5. Read data back -> still there"
sql "SELECT id, name FROM teams WHERE name = '$TEAM';"
echo "PERSISTED"
