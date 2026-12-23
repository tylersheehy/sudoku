#!/bin/bash
# Installs or updates the Sudoku server on an Ubuntu machine. Safe to run again: player data and keys are kept.
# Usage, from the project folder: sudo server/deploy/setup.sh your-name.duckdns.org
set -euo pipefail
cd "$(dirname "$0")"
address=${1:-}
[[ $EUID -eq 0 ]] || { echo "Run this with sudo."; exit 1; }
if [[ ! -f .env && ! $address =~ ^[a-z0-9.-]+$ ]]; then echo "Usage: sudo server/deploy/setup.sh your-name.duckdns.org"; exit 1; fi

if ! docker compose version >/dev/null 2>&1; then
  # Ubuntu's download servers sometimes drop out for a moment.
  apt-get -o Acquire::Retries=5 update
  apt-get -o Acquire::Retries=5 install -y docker.io docker-compose-v2 docker-buildx
fi

# Building needs more memory than the smallest machines have.
if [[ $(awk '/MemTotal/ {print $2}' /proc/meminfo) -lt 3000000 && -z $(swapon --show) ]]; then
  fallocate -l 3G /swapfile
  chmod 600 /swapfile
  mkswap /swapfile
  swapon /swapfile
  echo '/swapfile none swap sw 0 0' >> /etc/fstab
fi

# The key signs players' sessions. It is made here and never leaves this machine.
if [[ ! -f .env ]]; then
  (umask 077; printf 'SUDOKU_ADDRESS=%s\nSUDOKU_KEY_ID=%s\nSUDOKU_KEY=%s\n' "$address" "$(date +%Y%m%d)" "$(openssl rand -hex 32)" > .env)
elif [[ -n $address ]]; then
  sed -i "s/^SUDOKU_ADDRESS=.*/SUDOKU_ADDRESS=$address/" .env
fi

docker compose build --pull
docker compose up -d --remove-orphans

printf '17 4 * * * root %q >/dev/null\n' "$PWD/backup.sh" > /etc/cron.d/sudoku-backup
echo "Running. Check https://$(sed -n 's/^SUDOKU_ADDRESS=//p' .env)/health in a browser. The first certificate can take a minute."
