#!/usr/bin/env bash
# Azure Deployment Script
# Deploys the Pharma API to Azure with:
#   - Azure Container Apps (serverless containers, auto-scale, consumption pricing)
#   - Azure Database for PostgreSQL Flexible Server (managed, auto-backup)
#   - Azure Cache for Redis (managed, geo-redundant optional)
#   - Azure Container Registry (ACR) for Docker images
#   - Azure Key Vault for secrets
#
# Prerequisites:
#   - Azure CLI installed and logged in (az login)
#   - Docker installed
#
# Usage:
#   chmod +x infra/azure/deploy.sh
#   ./infra/azure/deploy.sh [--env dev|qa|prod] [--location eastus]

set -euo pipefail

# ── Config ────────────────────────────────────────────────────────────────────

APP_NAME="${APP_NAME:-pharma-api}"
ENV="${ENV:-dev}"
AZURE_LOCATION="${AZURE_LOCATION:-eastus}"    # Change to your preferred region
RESOURCE_GROUP="${APP_NAME}-${ENV}-rg"
ACR_NAME="${APP_NAME//-/}${ENV}acr"           # ACR names: alphanumeric only
DB_SERVER="${APP_NAME}-db-${ENV}"
REDIS_NAME="${APP_NAME}-redis-${ENV}"
KEYVAULT_NAME="${APP_NAME}-kv-${ENV}"
CONTAINER_ENV="${APP_NAME}-${ENV}-env"
APP_NAME_FULL="${APP_NAME}-${ENV}"

GREEN='\033[0;32m'; YELLOW='\033[1;33m'; RED='\033[0;31m'; NC='\033[0m'
info()  { echo -e "${GREEN}[Azure]${NC} $*"; }
warn()  { echo -e "${YELLOW}[WARN]${NC} $*"; }
error() { echo -e "${RED}[ERROR]${NC} $*"; exit 1; }

while [[ $# -gt 0 ]]; do
    case $1 in
        --env)      ENV="$2"; shift 2 ;;
        --location) AZURE_LOCATION="$2"; shift 2 ;;
        *)          error "Unknown argument: $1" ;;
    esac
done

SUBSCRIPTION_ID=$(az account show --query id -o tsv)
IMAGE_TAG=$(git rev-parse --short HEAD 2>/dev/null || date +%Y%m%d%H%M%S)

info "Subscription: ${SUBSCRIPTION_ID} | Location: ${AZURE_LOCATION} | Env: ${ENV}"

# ── Resource Group ─────────────────────────────────────────────────────────────

info "Step 1: Creating resource group..."
az group create \
    --name "${RESOURCE_GROUP}" \
    --location "${AZURE_LOCATION}" \
    --output none
info "Resource group: ${RESOURCE_GROUP}"

# ── Azure Container Registry ───────────────────────────────────────────────────

info "Step 2: Ensuring Azure Container Registry exists..."
az acr create \
    --resource-group "${RESOURCE_GROUP}" \
    --name "${ACR_NAME}" \
    --sku Basic \
    --location "${AZURE_LOCATION}" \
    --output none 2>/dev/null || true

ACR_LOGIN_SERVER=$(az acr show \
    --name "${ACR_NAME}" \
    --resource-group "${RESOURCE_GROUP}" \
    --query loginServer -o tsv)

info "ACR: ${ACR_LOGIN_SERVER}"

# Build and push image
info "Step 3: Building and pushing Docker image to ACR..."
az acr login --name "${ACR_NAME}"
IMAGE_URI="${ACR_LOGIN_SERVER}/${APP_NAME}:${IMAGE_TAG}"
docker build -t "${IMAGE_URI}" .
docker push "${IMAGE_URI}"
info "Image pushed: ${IMAGE_URI}"

# ── Key Vault ─────────────────────────────────────────────────────────────────

info "Step 4: Ensuring Key Vault exists..."
az keyvault create \
    --name "${KEYVAULT_NAME}" \
    --resource-group "${RESOURCE_GROUP}" \
    --location "${AZURE_LOCATION}" \
    --sku standard \
    --output none 2>/dev/null || true

# ── Azure Database for PostgreSQL ─────────────────────────────────────────────

info "Step 5: Checking Azure PostgreSQL Flexible Server..."
DB_EXISTS=$(az postgres flexible-server show \
    --name "${DB_SERVER}" \
    --resource-group "${RESOURCE_GROUP}" \
    --query state -o tsv 2>/dev/null || echo "NOT_FOUND")

if [[ "${DB_EXISTS}" == "NOT_FOUND" ]]; then
    warn "Creating PostgreSQL Flexible Server (takes ~3 minutes)..."
    DB_PASSWORD=$(openssl rand -base64 32 | tr -dc 'A-Za-z0-9!@#' | head -c 24)

    az postgres flexible-server create \
        --name "${DB_SERVER}" \
        --resource-group "${RESOURCE_GROUP}" \
        --location "${AZURE_LOCATION}" \
        --admin-user pharma_admin \
        --admin-password "${DB_PASSWORD}" \
        --sku-name Standard_B1ms \
        --tier Burstable \
        --storage-size 32 \
        --version 16 \
        --backup-retention 7 \
        --output none

    az postgres flexible-server db create \
        --resource-group "${RESOURCE_GROUP}" \
        --server-name "${DB_SERVER}" \
        --database-name pharma_db \
        --output none

    # Store in Key Vault
    az keyvault secret set \
        --vault-name "${KEYVAULT_NAME}" \
        --name "db-password" \
        --value "${DB_PASSWORD}" \
        --output none
    info "PostgreSQL created. Password stored in Key Vault."
fi

DB_FQDN=$(az postgres flexible-server show \
    --name "${DB_SERVER}" \
    --resource-group "${RESOURCE_GROUP}" \
    --query fullyQualifiedDomainName -o tsv)
info "PostgreSQL FQDN: ${DB_FQDN}"

# ── Azure Cache for Redis ──────────────────────────────────────────────────────

info "Step 6: Checking Azure Cache for Redis..."
REDIS_EXISTS=$(az redis show \
    --name "${REDIS_NAME}" \
    --resource-group "${RESOURCE_GROUP}" \
    --query provisioningState -o tsv 2>/dev/null || echo "NOT_FOUND")

if [[ "${REDIS_EXISTS}" == "NOT_FOUND" ]]; then
    warn "Creating Azure Redis Cache (takes ~10 minutes)..."
    az redis create \
        --name "${REDIS_NAME}" \
        --resource-group "${RESOURCE_GROUP}" \
        --location "${AZURE_LOCATION}" \
        --sku Basic \
        --vm-size c0 \
        --output none
fi

REDIS_HOST=$(az redis show \
    --name "${REDIS_NAME}" \
    --resource-group "${RESOURCE_GROUP}" \
    --query hostName -o tsv)
REDIS_KEY=$(az redis list-keys \
    --name "${REDIS_NAME}" \
    --resource-group "${RESOURCE_GROUP}" \
    --query primaryKey -o tsv)
info "Redis host: ${REDIS_HOST}"

# ── Retrieve secrets ──────────────────────────────────────────────────────────

DB_PASSWORD=$(az keyvault secret show \
    --vault-name "${KEYVAULT_NAME}" \
    --name "db-password" \
    --query value -o tsv)
GEMINI_KEY=$(az keyvault secret show \
    --vault-name "${KEYVAULT_NAME}" \
    --name "gemini-key" \
    --query value -o tsv 2>/dev/null || echo "")

# ── Container Apps Environment ────────────────────────────────────────────────

info "Step 7: Ensuring Container Apps environment exists..."
az containerapp env create \
    --name "${CONTAINER_ENV}" \
    --resource-group "${RESOURCE_GROUP}" \
    --location "${AZURE_LOCATION}" \
    --output none 2>/dev/null || true

# ── Deploy Container App ───────────────────────────────────────────────────────

info "Step 8: Deploying Container App..."
ACR_PASSWORD=$(az acr credential show --name "${ACR_NAME}" --query "passwords[0].value" -o tsv)

az containerapp create \
    --name "${APP_NAME_FULL}" \
    --resource-group "${RESOURCE_GROUP}" \
    --environment "${CONTAINER_ENV}" \
    --image "${IMAGE_URI}" \
    --registry-server "${ACR_LOGIN_SERVER}" \
    --registry-username "${ACR_NAME}" \
    --registry-password "${ACR_PASSWORD}" \
    --target-port 8000 \
    --ingress external \
    --min-replicas 0 \
    --max-replicas 10 \
    --cpu 0.5 \
    --memory 1.0Gi \
    --command "gunicorn" \
    --args "app.main:app,-c,gunicorn.conf.py" \
    --env-vars \
        "ENVIRONMENT=${ENV}" \
        "DATABASE_URL=postgresql+asyncpg://pharma_admin:${DB_PASSWORD}@${DB_FQDN}:5432/pharma_db" \
        "DATABASE_URL_SYNC=postgresql://pharma_admin:${DB_PASSWORD}@${DB_FQDN}:5432/pharma_db" \
        "REDIS_URL=rediss://:${REDIS_KEY}@${REDIS_HOST}:6380/0" \
        "GEMINI_API_KEY=${GEMINI_KEY}" \
    --output none 2>/dev/null || \
az containerapp update \
    --name "${APP_NAME_FULL}" \
    --resource-group "${RESOURCE_GROUP}" \
    --image "${IMAGE_URI}" \
    --output none

APP_URL=$(az containerapp show \
    --name "${APP_NAME_FULL}" \
    --resource-group "${RESOURCE_GROUP}" \
    --query "properties.configuration.ingress.fqdn" -o tsv)

info ""
info "=== Azure Deployment Complete ==="
info "App URL:    https://${APP_URL}"
info "Resource Group: ${RESOURCE_GROUP}"
info "Container Apps scale to ZERO when idle"
info ""
info "Run DB migrations:"
warn "  az containerapp job create --name migrate-${ENV} \\"
warn "    --resource-group ${RESOURCE_GROUP} \\"
warn "    --environment ${CONTAINER_ENV} \\"
warn "    --image ${IMAGE_URI} \\"
warn "    --replica-timeout 300 \\"
warn "    --command 'alembic upgrade head'"

sleep 5
HTTP_STATUS=$(curl -sk -o /dev/null -w "%{http_code}" "https://${APP_URL}/api/health" || echo "000")
if [[ "${HTTP_STATUS}" == "200" ]]; then
    info "Health check passed!"
else
    warn "Health check returned ${HTTP_STATUS} — app may still be warming up"
fi
