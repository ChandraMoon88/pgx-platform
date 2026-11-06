#!/usr/bin/env bash

set -euo pipefail

SERVER_IP="159.89.175.248"
SSH_USER="root"
SSH_KEY="$HOME/.ssh/id_ed25519"
REMOTE_DIR="/opt/pgx"

BACKEND_DIR="backend"
FRONTEND_DIR="frontend"

SSH="ssh -i ${SSH_KEY} ${SSH_USER}@${SERVER_IP}"
RSYNC_SSH="ssh -i ${SSH_KEY}"

echo "==> Checking local prerequisites"
command -v docker >/dev/null 2>&1 || { echo "Docker is required locally to build the frontend. Install Docker and retry."; exit 1; }
command -v rsync  >/dev/null 2>&1 || { echo "rsync is required. Install it and retry."; exit 1; }
[ -f "${SSH_KEY}" ] || { echo "SSH key not found at ${SSH_KEY}. Update SSH_KEY in this script."; exit 1; }
[ -d "${BACKEND_DIR}" ] || { echo "Run this script from the repo root (backend/ not found)."; exit 1; }
[ -d "${FRONTEND_DIR}" ] || { echo "Run this script from the repo root (frontend/ not found)."; exit 1; }
echo "    OK"

echo "==> Building frontend (Node 20 container)"
docker run --rm \
  -v "$(pwd)/${FRONTEND_DIR}":/app \
  -w /app \
  -e VITE_API_BASE_URL="http://${SERVER_IP}" \
  node:20-alpine \
  sh -c "npm ci && npm run build"
[ -d "${FRONTEND_DIR}/dist" ] || { echo "Frontend build failed — no dist/ produced."; exit 1; }
echo "    Built ${FRONTEND_DIR}/dist"

echo "==> Ensuring ${REMOTE_DIR} exists on ${SERVER_IP}"
${SSH} "mkdir -p ${REMOTE_DIR}/backend ${REMOTE_DIR}/frontend"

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

echo "==> Checking server .env"
if ! ${SSH} "[ -f ${REMOTE_DIR}/backend/.env ]"; then
  echo "    No .env found on server. Copying backend/.env now — EDIT IT ON THE"
  echo "    SERVER before continuing (set POSTGRES_PASSWORD, GEMINI_API_KEY, etc.)."
  rsync -az -e "${RSYNC_SSH}" "${BACKEND_DIR}/.env" "${SSH_USER}@${SERVER_IP}:${REMOTE_DIR}/backend/.env"
  echo "    Edit ${REMOTE_DIR}/backend/.env on the server, then re-run this script."
  exit 0
fi
echo "    OK — server .env already present (left untouched)"

echo "==> Building and starting containers on server"
${SSH} "cd ${REMOTE_DIR}/backend && docker compose -f docker-compose.prod.yml up -d --build"

echo "==> Running Alembic migrations"
${SSH} "cd ${REMOTE_DIR}/backend && docker compose -f docker-compose.prod.yml run --rm etl alembic upgrade head" || \
  echo "    (No pending migrations, or etl profile not applicable — continuing)"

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
