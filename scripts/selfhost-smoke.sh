#!/usr/bin/env bash
# Builds the self-hosted image and proves it boots: throwaway Postgres + app,
# waits for /api/health. Needs Docker; needs no cloud credentials.
#   scripts/selfhost-smoke.sh            # build + run + check + clean up
set -euo pipefail
cd "$(dirname "$0")/.."

net="fp-smoke-$$"
img="family-planz:smoke"
cleanup() {
	docker rm -f "$net-app" "$net-db" >/dev/null 2>&1 || true
	docker network rm "$net" >/dev/null 2>&1 || true
}
trap cleanup EXIT

docker build -t "$img" .
docker network create "$net" >/dev/null
docker run -d --name "$net-db" --network "$net" \
	-e POSTGRES_USER=familyplanz -e POSTGRES_PASSWORD=smoke -e POSTGRES_DB=familyplanz \
	postgres:16-alpine >/dev/null
for _ in $(seq 1 30); do
	docker exec "$net-db" pg_isready -U familyplanz -d familyplanz >/dev/null 2>&1 && break
	sleep 1
done

secret() { head -c 32 /dev/urandom | od -An -tx1 | tr -d ' \n'; }
docker run -d --name "$net-app" --network "$net" -p 127.0.0.1:0:3000 \
	-e DATABASE_URL=postgres://familyplanz:smoke@"$net-db":5432/familyplanz \
	-e SITE_URL=http://localhost:3000 -e ORIGIN=http://localhost:3000 \
	-e BETTER_AUTH_SECRET="$(secret)" -e EMAILSECRET="$(secret)" -e CRON_SECRET="$(secret)" \
	-e NOREPLYEMAIL=noreply@example.invalid \
	"$img" >/dev/null
port=$(docker port "$net-app" 3000/tcp | head -1 | sed 's/.*://')

for _ in $(seq 1 60); do
	if out=$(curl -fsS "http://127.0.0.1:$port/api/health" 2>/dev/null); then
		echo "health: $out"
		echo "self-host smoke OK"
		exit 0
	fi
	sleep 2
done
echo "self-host smoke FAILED: /api/health never answered" >&2
docker logs "$net-app" | tail -40 >&2
exit 1
