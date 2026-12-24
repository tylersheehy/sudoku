#!/bin/bash
# Installs the server as on the public machine, under the name "localhost", then checks HTTPS, request limits and
# backups. CI runs it on a throwaway machine. Don't run it on the real server.
set -euo pipefail
cd "$(dirname "$0")/../.."
[[ ${CI:-} == true ]] || { echo "Only for CI."; exit 1; }
# GitHub's own proxy holds port 443 on some of its machines, so here Caddy is reached on other ports. Docker reads this
# extra file by itself; the public machine doesn't have it and uses 80 and 443.
http=18080 https=18443
printf 'services: { caddy: { ports: !override ["%s:80", "%s:443"] } }\n' $http $https > server/deploy/compose.override.yaml
# If a port is taken, this shows by what.
ports() { echo "Using ports $http and $https:"; sudo ss -Htanp "( sport = :$http or sport = :$https )"; sudo docker ps -a --format '{{.Names}} {{.Status}} {{.Ports}}'; }
ports
trap 'ports' ERR
sudo server/deploy/setup.sh localhost
site=https://localhost:$https
curl -fsSk --retry 30 --retry-delay 1 --retry-all-errors "$site/health"

expect() { [[ $2 == "$3" ]] || { echo "$1: got $2, expected $3"; exit 1; }; echo "$1: ok"; }
code() { curl -sk -o /dev/null -w '%{http_code}' "$@"; }
expect "Plain HTTP moves to HTTPS" "$(code http://localhost:$http/health)" 308
expect "The game may ask" "$(code -H 'Origin: chrome-extension://gclkflfijgbgdkmilpoljdhbndkanebm' "$site/health")" 200
expect "Other sites may not" "$(code -H 'Origin: https://example.com' "$site/health")" 403

# Ten sign-ins a minute. Claiming to be someone else must not help, and must not use up another person's share.
for i in $(seq 11); do last=$(code -H "X-Forwarded-For: 203.0.113.$i" -d '{"token":"made-up-token"}' "$site/v1/auth/google"); done
expect "A pretend address doesn't avoid the limit" "$last" 429
cd server/deploy
other=$(sudo docker compose exec -T server curl -sk --resolve localhost:443:172.30.0.2 -o /dev/null -w '%{http_code}' -d '{"token":"made-up-token"}' https://localhost/v1/auth/google)
expect "Another visitor isn't limited" "$other" 401
expect "The server can't be reached around Caddy" "$(code http://localhost:8080/health || true)" 000

curl -fsSk "$site/v1/daily?day=20260101&difficulty=0" >/dev/null
copy=$(sudo ./backup.sh | tail -1)
expect "The backup holds the puzzle" "$(sudo python3 -c 'import sqlite3,sys; print(sqlite3.connect(sys.argv[1]).execute("SELECT count(*) FROM daily_puzzles WHERE day=20260101").fetchone()[0])' "$copy")" 1

# The restore steps from docs/oracle-setup.md: a puzzle requested after the backup must be gone.
curl -fsSk "$site/v1/daily?day=20260102&difficulty=0" >/dev/null
sudo docker compose stop server
sudo docker compose cp "$copy" server:/data/restored.db
sudo docker compose run --rm --no-deps -u 0 --entrypoint sh server -c \
  'mkdir -p /data/old && mv /data/sudoku.db* /data/old/ ; mv /data/restored.db /data/sudoku.db && chown -R 10001:10001 /data'
sudo docker compose start server
curl -fsSk --retry 30 --retry-delay 1 --retry-all-errors "$site/health"
sleep 1
copy=$(sudo ./backup.sh | tail -1)
expect "Restoring brings back the backup" "$(sudo python3 -c 'import sqlite3,sys; print([r[0] for r in sqlite3.connect(sys.argv[1]).execute("SELECT day FROM daily_puzzles WHERE day<20260103")])' "$copy")" "[20260101]"

key=$(sudo grep SUDOKU_KEY= .env | sha256sum)
sudo ./setup.sh
expect "Updating keeps the key" "$(sudo grep SUDOKU_KEY= .env | sha256sum)" "$key"
expect "The key is private" "$(stat -c %a .env)" 600
curl -fsSk --retry 30 --retry-delay 1 --retry-all-errors "$site/health"
