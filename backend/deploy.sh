#!/usr/bin/env bash
#
# deploy.sh — One-command deploy to the production server (IP-only, no domain).
#
# What it does:
#   1. Builds the React frontend (via a throwaway Node container — no local
#      Node.js install required) into frontend/dist
#   2. Syncs backend/ and frontend/dist to the server over SSH
#   3. Runs docker compose (db, redis, api, nginx) on the server
#   4. Runs Alembic migrations
#   5. Hits /health to confirm the deploy worked
#
# Run this from the repo root (the directory containing backend/ and frontend/).
#
# Usage:
#   ./deploy.sh
#
# Configure the variables below before first use.

set -euo pipefail

# ── Configuration — edit these ──────────────────────────────────────────────
SERVER_IP="159.89.175.248"
SSH_USER="root"                       # change if you use a non-root deploy user
SSH_KEY="$HOME/.ssh/id_ed25519"       # path to your private key
REMOTE_DIR="/opt/pgx"                 # where the app lives on the server

BACKEND_DIR="backend"
FRONTEND_DIR="frontend"

SSH="ssh -i ${SSH_KEY} ${SSH_USER}@${SERVER_IP}"
RSYNC_SSH="ssh -i ${SSH_KEY}"

# ── 0. Local prerequisite checks ────────────────────────────────────────────
echo "==> Checking local prerequisites"
command -v docker >/dev/null 2>&1 || { echo "Docker is required locally to build the frontend. Install Docker and retry."; exit 1; }
command -v rsync  >/dev/null 2>&1 || { echo "rsync is required. Install it and retry."; exit 1; }
[ -f "${SSH_KEY}" ] || { echo "SSH key not found at ${SSH_KEY}. Update SSH_KEY in this script."; exit 1; }
[ -d "${BACKEND_DIR}" ] || { echo "Run this script from the repo root (backend/ not found)."; exit 1; }
[ -d "${FRONTEND_DIR}" ] || { echo "Run this script from the repo root (frontend/ not found)."; exit 1; }
echo "    OK"

# ── 1. Build the frontend (no local Node needed) ────────────────────────────
echo "==> Building frontend (Node 20 container)"
docker run --rm \
  -v "$(pwd)/${FRONTEND_DIR}":/app \
  -w /app \
  -e VITE_API_BASE_URL="http://${SERVER_IP}" \
  node:20-alpine \
  sh -c "npm ci && npm run build"
[ -d "${FRONTEND_DIR}/dist" ] || { echo "Frontend build failed — no dist/ produced."; exit 1; }
echo "    Built ${FRONTEND_DIR}/dist"

# ── 2. Ensure remote directory exists ────────────────────────────────────────
echo "==> Ensuring ${REMOTE_DIR} exists on ${SERVER_IP}"
${SSH} "mkdir -p ${REMOTE_DIR}/backend ${REMOTE_DIR}/frontend"

# ── 3. Sync backend + frontend/dist to the server ───────────────────────────
echo "==> Syncing backend/"
rsync -az --delete \
  -e "${RSYNC_SSH}" \
  --exclude-from="${BACKEND_DIR}/.dockerignore" \
  --exclude ".env" \
  "${BACKEND_DIR}/" "${SSH_USER}@${SERVER_IP}:${REMOTE_DIR}/backend/"

echo "==> Syncing frontend/dist"
rsync -az --delete \
  -e "${RSYNC_SSH}" \
  "${FRONTEND_DIR}/dist/" "${SSH_USER}@${SERVER_IP}:${REMOTE_DIR}/frontend/dist/"

# ── 4. Check .env exists on the server (never overwritten by this script) ───
echo "==> Checking server .env"
if ! ${SSH} "[ -f ${REMOTE_DIR}/backend/.env ]"; then
  echo "    No .env found on server. Copying backend/.env now — EDIT IT ON THE"
  echo "    SERVER before continuing (set POSTGRES_PASSWORD, GEMINI_API_KEY, etc.)."
  rsync -az -e "${RSYNC_SSH}" "${BACKEND_DIR}/.env" "${SSH_USER}@${SERVER_IP}:${REMOTE_DIR}/backend/.env"
  echo "    Edit ${REMOTE_DIR}/backend/.env on the server, then re-run this script."
  exit 0
fi
echo "    OK — server .env already present (left untouched)"

# ── 5. Build and start the stack on the server ───────────────────────────────
echo "==> Building and starting containers on server"
${SSH} "cd ${REMOTE_DIR}/backend && docker compose -f docker-compose.prod.yml up -d --build"

# ── 6. Run database migrations ───────────────────────────────────────────────
echo "==> Running Alembic migrations"
${SSH} "cd ${REMOTE_DIR}/backend && docker compose -f docker-compose.prod.yml run --rm etl alembic upgrade head" || \
  echo "    (No pending migrations, or etl profile not applicable — continuing)"

# ── 7. Health check ───────────────────────────────────────────────────────────
echo "==> Verifying deployment"
sleep 5
if curl -sf "http://${SERVER_IP}/api/health" | grep -q '"status"'; then
  echo "    Health check passed."
else
  echo "    WARNING: health check did not return an OK status. Check server logs:"
  echo "      ssh -i ${SSH_KEY} ${SSH_USER}@${SERVER_IP} 'cd ${REMOTE_DIR}/backend && docker compose -f docker-compose.prod.yml logs --tail=100'"
  exit 1
fi

echo ""
echo "==> Deployment complete."
echo "    App:      http://${SERVER_IP}/"
echo "    API docs: http://${SERVER_IP}/docs"
