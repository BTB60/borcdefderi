#!/usr/bin/env bash
# Pull the latest main and rebuild the containers. Run on the server from /opt/hesabpro/deploy/vps:
#   bash deploy.sh
set -euo pipefail
cd "$(dirname "$0")"
[ -f .env ] || { echo "Missing .env (cp .env.example .env)"; exit 1; }
git -C ../.. pull --ff-only
docker compose up -d --build
docker image prune -f
docker compose ps
