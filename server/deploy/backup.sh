#!/bin/bash
# Saves a checked copy of the database in /var/backups/sudoku and deletes copies before they are 14 days old, as the
# privacy policy promises. setup.sh runs it every night.
# These copies are on the same machine: download them too, with tools/download-backup.ps1.
set -euo pipefail
cd "$(dirname "$0")"
folder=/var/backups/sudoku
owner=${SUDO_USER:-$(getent passwd 1001 1000 | head -1 | cut -d: -f1)}
install -d -m 700 -o "${owner:-root}" "$folder"
docker compose exec -T server rm -f /tmp/backup.db
docker compose exec -T server server backup /tmp/backup.db
copy="$folder/sudoku-$(date -u +%Y%m%d-%H%M%S).db"
docker compose cp server:/tmp/backup.db "$copy"
docker compose exec -T server rm -f /tmp/backup.db
chown "${owner:-root}" "$copy"
chmod 600 "$copy"
find "$folder" -name 'sudoku-*.db' -mmin +$((13 * 24 * 60)) -delete
echo "$copy"
