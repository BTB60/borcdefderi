#!/usr/bin/env bash
# Pull the latest main and rebuild the containers. Run on the server from /opt/hesabpro/deploy/vps:
#   bash deploy.sh
set -euo pipefail
cd "$(dirname "$0")"
[ -f .env ] || { echo "Missing .env (cp .env.example .env)"; exit 1; }
caddy_before=$(sha1sum Caddyfile)
git -C ../.. pull --ff-only
docker compose up -d --build
# The Caddyfile is bind-mounted as a file: git replaces the file, so Caddy only sees a change after a restart.
if [ "$caddy_before" != "$(sha1sum Caddyfile)" ]; then docker compose restart caddy; fi
docker image prune -f
docker compose ps
