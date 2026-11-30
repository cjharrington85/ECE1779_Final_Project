#!/usr/bin/env bash
# ~25s demo on the LIVE swarm: data survives the Postgres task being destroyed,
# because it lives on the DigitalOcean Block Storage Volume (bind mount), not in the container.
#
# Run on the manager droplet, or from your laptop:
#   MANAGER=root@159.89.114.78 [SSH_OPTS="-i ~/ssh-key1"] ./demo-persistence-swarm.sh
#
# Writes one harmless row to `teams` and leaves it there (delete after: see bottom).
set -euo pipefail

if [ -n "${MANAGER:-}" ]; then   # re-run this script on the manager over ssh
  # shellcheck disable=SC2086
  exec ssh ${SSH_OPTS:-} -t "$MANAGER" 'bash -s' < "$0"
fi

SVC=taskapp-db_db
echo() { printf '\n\033[1;36m== %s\033[0m\n' "$1"; }
cid() { docker ps -q -f "name=${SVC}\." -f health=healthy | head -1; }
wait_db() { until [ -n "$(cid)" ] && docker exec "$(cid)" pg_isready -U taskapp -d taskapp -q 2>/dev/null; do sleep 0.5; done; }
sql() { docker exec "$(cid)" psql -U taskapp -d taskapp -tA -c "$1"; }

wait_db
echo "1. Live DB: container $(cid | cut -c1-12), data on block volume"
docker inspect "$(cid)" --format '   mount: {{range .Mounts}}{{.Source}} -> {{.Destination}}{{end}}'

echo "2. Write data: create a team"
TEAM="Demo Team $(date +%H:%M:%S)"
sql "INSERT INTO teams (name) VALUES ('$TEAM');"
sql "SELECT id, name FROM teams ORDER BY id DESC LIMIT 1;"
OLD=$(cid | cut -c1-12)

echo "3. DESTROY the DB: docker service scale ${SVC}=0"
docker service scale "$SVC=0" >/dev/null
while [ -n "$(docker ps -q -f "name=${SVC}\.")" ]; do sleep 0.5; done
echo "   running db containers: 0"

echo "4. Bring it back: scale=1 (brand-new container)"
docker service scale "$SVC=1" >/dev/null
wait_db
echo "   old container: $OLD   new container: $(cid | cut -c1-12)"

echo "5. Read data back -> still there"
sql "SELECT id, name FROM teams WHERE name = '$TEAM';"
echo "PERSISTED"

# Cleanup afterwards:
# docker exec $(docker ps -q -f name=taskapp-db_db) psql -U taskapp -d taskapp -c "DELETE FROM teams WHERE name LIKE 'Demo Team %';"
