#!/usr/bin/env bash
# GCP Deployment Script
# Deploys the Pharma API to Google Cloud with:
#   - Cloud Run (serverless containers, auto-scales to zero when idle)
#   - Cloud SQL PostgreSQL (managed, auto-backup, private IP)
#   - Memorystore Redis (managed Redis, no maintenance)
#   - Artifact Registry for Docker images
#   - Cloud Secret Manager for credentials
#
# Cost note: Cloud Run scales to ZERO when not in use (pay per request).
# For a low-traffic pharma portal this is often the cheapest GCP option.
#
# Prerequisites:
#   - gcloud CLI installed and authenticated (gcloud auth login)
#   - Docker installed
#
# Usage:
#   chmod +x infra/gcp/deploy.sh
#   ./infra/gcp/deploy.sh [--env dev|qa|prod] [--project YOUR_PROJECT_ID]

set -euo pipefail

# ── Config ────────────────────────────────────────────────────────────────────

APP_NAME="${APP_NAME:-pharma-api}"
GCP_PROJECT="${GCP_PROJECT:-$(gcloud config get-value project 2>/dev/null)}"
GCP_REGION="${GCP_REGION:-asia-south1}"         # Mumbai -- change to yours
ENV="${ENV:-dev}"

REPO_NAME="${APP_NAME}-repo"
SERVICE_NAME="${APP_NAME}-${ENV}"
DB_INSTANCE="${APP_NAME}-db-${ENV}"
REDIS_INSTANCE="${APP_NAME}-redis-${ENV}"

GREEN='\033[0;32m'; YELLOW='\033[1;33m'; RED='\033[0;31m'; NC='\033[0m'
info()  { echo -e "${GREEN}[GCP]${NC} $*"; }
warn()  { echo -e "${YELLOW}[WARN]${NC} $*"; }
error() { echo -e "${RED}[ERROR]${NC} $*"; exit 1; }

while [[ $# -gt 0 ]]; do
    case $1 in
        --env)     ENV="$2"; shift 2 ;;
        --project) GCP_PROJECT="$2"; shift 2 ;;
        --region)  GCP_REGION="$2"; shift 2 ;;
        *)         error "Unknown argument: $1" ;;
    esac
done

[[ -z "${GCP_PROJECT}" ]] && error "GCP project not set. Run: gcloud config set project YOUR_PROJECT_ID"

ARTIFACT_REGISTRY="${GCP_REGION}-docker.pkg.dev/${GCP_PROJECT}/${REPO_NAME}"
IMAGE_TAG=$(git rev-parse --short HEAD 2>/dev/null || date +%Y%m%d%H%M%S)
IMAGE_URI="${ARTIFACT_REGISTRY}/${APP_NAME}:${IMAGE_TAG}"

info "Project: ${GCP_PROJECT} | Region: ${GCP_REGION} | Env: ${ENV}"

# ── Enable required APIs ───────────────────────────────────────────────────────

info "Step 1: Enabling required GCP APIs..."
gcloud services enable \
    run.googleapis.com \
    sqladmin.googleapis.com \
    redis.googleapis.com \
    artifactregistry.googleapis.com \
    secretmanager.googleapis.com \
    vpcaccess.googleapis.com \
    --project="${GCP_PROJECT}" --quiet
info "APIs enabled"

# ── Artifact Registry ─────────────────────────────────────────────────────────

info "Step 2: Ensuring Artifact Registry repository exists..."
gcloud artifacts repositories create "${REPO_NAME}" \
    --repository-format=docker \
    --location="${GCP_REGION}" \
    --project="${GCP_PROJECT}" 2>/dev/null || true

gcloud auth configure-docker "${GCP_REGION}-docker.pkg.dev" --quiet

# ── Build and push ─────────────────────────────────────────────────────────────

info "Step 3: Building and pushing Docker image..."
docker build -t "${IMAGE_URI}" .
docker push "${IMAGE_URI}"
info "Image: ${IMAGE_URI}"

# ── Cloud SQL ─────────────────────────────────────────────────────────────────

info "Step 4: Checking Cloud SQL instance..."
DB_EXISTS=$(gcloud sql instances describe "${DB_INSTANCE}" \
    --project="${GCP_PROJECT}" \
    --format="value(state)" 2>/dev/null || echo "NOT_FOUND")

if [[ "${DB_EXISTS}" == "NOT_FOUND" ]]; then
    warn "Creating Cloud SQL instance (takes ~3 minutes)..."
    DB_PASSWORD=$(openssl rand -base64 32 | tr -dc 'A-Za-z0-9' | head -c 24)

    gcloud sql instances create "${DB_INSTANCE}" \
        --database-version=POSTGRES_16 \
        --tier=db-f1-micro \
        --region="${GCP_REGION}" \
        --storage-type=SSD \
        --storage-size=20GB \
        --storage-auto-increase \
        --backup-start-time=02:00 \
        --retained-backups-count=7 \
        --project="${GCP_PROJECT}"

    gcloud sql users set-password postgres \
        --instance="${DB_INSTANCE}" \
        --password="${DB_PASSWORD}" \
        --project="${GCP_PROJECT}"

    gcloud sql databases create pharma_db \
        --instance="${DB_INSTANCE}" \
        --project="${GCP_PROJECT}"

    # Store in Secret Manager
    echo -n "${DB_PASSWORD}" | gcloud secrets create "${APP_NAME}-${ENV}-db-password" \
        --data-file=- --project="${GCP_PROJECT}" 2>/dev/null || \
    echo -n "${DB_PASSWORD}" | gcloud secrets versions add "${APP_NAME}-${ENV}-db-password" \
        --data-file=- --project="${GCP_PROJECT}"
    info "Cloud SQL created. Password stored in Secret Manager."
fi

DB_IP=$(gcloud sql instances describe "${DB_INSTANCE}" \
    --project="${GCP_PROJECT}" \
    --format="value(ipAddresses[0].ipAddress)")
info "Cloud SQL IP: ${DB_IP}"

# ── Memorystore Redis ─────────────────────────────────────────────────────────

info "Step 5: Checking Memorystore Redis..."
REDIS_EXISTS=$(gcloud redis instances describe "${REDIS_INSTANCE}" \
    --region="${GCP_REGION}" \
    --project="${GCP_PROJECT}" \
    --format="value(state)" 2>/dev/null || echo "NOT_FOUND")

if [[ "${REDIS_EXISTS}" == "NOT_FOUND" ]]; then
    warn "Creating Memorystore Redis instance..."
    gcloud redis instances create "${REDIS_INSTANCE}" \
        --size=1 \
        --region="${GCP_REGION}" \
        --redis-version=redis_7_0 \
        --project="${GCP_PROJECT}"
fi

REDIS_IP=$(gcloud redis instances describe "${REDIS_INSTANCE}" \
    --region="${GCP_REGION}" \
    --project="${GCP_PROJECT}" \
    --format="value(host)")
info "Redis IP: ${REDIS_IP}"

# ── Retrieve secrets ──────────────────────────────────────────────────────────

DB_PASSWORD=$(gcloud secrets versions access latest \
    --secret="${APP_NAME}-${ENV}-db-password" \
    --project="${GCP_PROJECT}")
GEMINI_KEY=$(gcloud secrets versions access latest \
    --secret="${APP_NAME}-${ENV}-gemini-key" \
    --project="${GCP_PROJECT}" 2>/dev/null || echo "")

# ── Deploy to Cloud Run ───────────────────────────────────────────────────────

info "Step 6: Deploying to Cloud Run..."
gcloud run deploy "${SERVICE_NAME}" \
    --image="${IMAGE_URI}" \
    --region="${GCP_REGION}" \
    --platform=managed \
    --allow-unauthenticated \
    --min-instances=0 \
    --max-instances=10 \
    --concurrency=80 \
    --cpu=1 \
    --memory=1Gi \
    --timeout=120 \
    --set-env-vars="ENVIRONMENT=${ENV}" \
    --set-env-vars="DATABASE_URL=postgresql+asyncpg://postgres:${DB_PASSWORD}@${DB_IP}:5432/pharma_db" \
    --set-env-vars="DATABASE_URL_SYNC=postgresql://postgres:${DB_PASSWORD}@${DB_IP}:5432/pharma_db" \
    --set-env-vars="REDIS_URL=redis://${REDIS_IP}:6379/0" \
    --set-env-vars="GEMINI_API_KEY=${GEMINI_KEY}" \
    --command="gunicorn" \
    --args="app.main:app,-c,gunicorn.conf.py" \
    --project="${GCP_PROJECT}" \
    --quiet

SERVICE_URL=$(gcloud run services describe "${SERVICE_NAME}" \
    --region="${GCP_REGION}" \
    --project="${GCP_PROJECT}" \
    --format="value(status.url)")

info ""
info "=== GCP Deployment Complete ==="
info "Service URL: ${SERVICE_URL}"
info "Cloud Run scales to ZERO when idle (no idle compute cost)"
info ""
info "Run migrations:"
warn "  gcloud run jobs create migrate-${ENV} --image ${IMAGE_URI} \\"
warn "    --command alembic --args 'upgrade,head' --region ${GCP_REGION}"
warn "  gcloud run jobs execute migrate-${ENV} --region ${GCP_REGION}"

# Health check
info "Verifying deployment..."
sleep 5
HTTP_STATUS=$(curl -s -o /dev/null -w "%{http_code}" "${SERVICE_URL}/api/health" || echo "000")
if [[ "${HTTP_STATUS}" == "200" ]]; then
    info "Health check passed: ${SERVICE_URL}/api/health"
else
    warn "Health check returned ${HTTP_STATUS} -- service may still be starting"
fi
