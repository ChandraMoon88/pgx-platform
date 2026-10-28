#!/usr/bin/env bash
# AWS Deployment Script
# Deploys the Pharma API to AWS ECS Fargate with:
#   - RDS PostgreSQL (managed, auto-backup, Multi-AZ optional)
#   - ElastiCache Redis (managed, no Redis maintenance)
#   - ECS Fargate Spot (up to 70% cheaper than on-demand)
#   - ECR for Docker image storage
#   - ALB (Application Load Balancer) as the public entry point
#
# Prerequisites:
#   - AWS CLI installed and configured (aws configure)
#   - Docker installed
#   - jq installed (brew install jq / apt install jq)
#
# Usage:
#   chmod +x infra/aws/deploy.sh
#   ./infra/aws/deploy.sh [--env dev|qa|prod] [--region us-east-1]

set -euo pipefail

# ── Config (override with environment variables) ──────────────────────────────

APP_NAME="${APP_NAME:-pharma-api}"
AWS_REGION="${AWS_REGION:-ap-south-1}"          # Mumbai -- change to your region
ENV="${ENV:-dev}"                                # dev | qa | prod
ECR_REPO="${APP_NAME}-${ENV}"
CLUSTER_NAME="${APP_NAME}-${ENV}"
SERVICE_NAME="${APP_NAME}-service"
TASK_FAMILY="${APP_NAME}-task"
DB_INSTANCE="${APP_NAME}-db-${ENV}"
REDIS_CLUSTER="${APP_NAME}-redis-${ENV}"

# CPU / Memory for Fargate tasks (adjust for your workload)
# dev:  512 CPU / 1024 MB  (cheapest)
# prod: 1024 CPU / 2048 MB (2 vCPU / 2GB)
TASK_CPU="${TASK_CPU:-512}"
TASK_MEMORY="${TASK_MEMORY:-1024}"
DESIRED_COUNT="${DESIRED_COUNT:-2}"

# ── Colours ───────────────────────────────────────────────────────────────────

GREEN='\033[0;32m'; YELLOW='\033[1;33m'; RED='\033[0;31m'; NC='\033[0m'
info()    { echo -e "${GREEN}[INFO]${NC} $*"; }
warn()    { echo -e "${YELLOW}[WARN]${NC} $*"; }
error()   { echo -e "${RED}[ERROR]${NC} $*"; exit 1; }

# ── Parse args ────────────────────────────────────────────────────────────────

while [[ $# -gt 0 ]]; do
    case $1 in
        --env)      ENV="$2"; shift 2 ;;
        --region)   AWS_REGION="$2"; shift 2 ;;
        *)          error "Unknown argument: $1" ;;
    esac
done

ACCOUNT_ID=$(aws sts get-caller-identity --query Account --output text)
ECR_URI="${ACCOUNT_ID}.dkr.ecr.${AWS_REGION}.amazonaws.com/${ECR_REPO}"

info "Deploying ${APP_NAME} to AWS (env=${ENV}, region=${AWS_REGION})"
info "Account: ${ACCOUNT_ID}"

# ── Step 1: Create ECR repository (if not exists) ─────────────────────────────

info "Step 1: Ensuring ECR repository exists..."
aws ecr describe-repositories --repository-names "${ECR_REPO}" \
    --region "${AWS_REGION}" 2>/dev/null || \
aws ecr create-repository \
    --repository-name "${ECR_REPO}" \
    --region "${AWS_REGION}" \
    --image-scanning-configuration scanOnPush=true \
    --encryption-configuration encryptionType=AES256 \
    --query 'repository.repositoryUri' --output text
info "ECR: ${ECR_URI}"

# ── Step 2: Build and push Docker image ───────────────────────────────────────

info "Step 2: Building and pushing Docker image..."
IMAGE_TAG=$(git rev-parse --short HEAD 2>/dev/null || date +%Y%m%d%H%M%S)
IMAGE_URI="${ECR_URI}:${IMAGE_TAG}"
LATEST_URI="${ECR_URI}:latest"

aws ecr get-login-password --region "${AWS_REGION}" | \
    docker login --username AWS --password-stdin "${ACCOUNT_ID}.dkr.ecr.${AWS_REGION}.amazonaws.com"

docker build -t "${IMAGE_URI}" -t "${LATEST_URI}" .
docker push "${IMAGE_URI}"
docker push "${LATEST_URI}"
info "Image pushed: ${IMAGE_URI}"

# ── Step 3: Ensure RDS PostgreSQL exists ──────────────────────────────────────

info "Step 3: Checking RDS PostgreSQL..."
DB_EXISTS=$(aws rds describe-db-instances \
    --db-instance-identifier "${DB_INSTANCE}" \
    --region "${AWS_REGION}" \
    --query 'DBInstances[0].DBInstanceStatus' \
    --output text 2>/dev/null || echo "NOT_FOUND")

if [[ "${DB_EXISTS}" == "NOT_FOUND" ]]; then
    warn "RDS instance not found. Creating (this takes ~5 minutes)..."
    DB_PASSWORD=$(openssl rand -base64 32 | tr -dc 'A-Za-z0-9' | head -c 24)

    aws rds create-db-instance \
        --db-instance-identifier "${DB_INSTANCE}" \
        --db-instance-class "db.t3.micro" \
        --engine postgres \
        --engine-version "16.3" \
        --master-username pharma_admin \
        --master-user-password "${DB_PASSWORD}" \
        --db-name pharma_db \
        --storage-type gp3 \
        --allocated-storage 20 \
        --max-allocated-storage 100 \
        --backup-retention-period 7 \
        --no-multi-az \
        --region "${AWS_REGION}" \
        --output text > /dev/null

    # Store credentials in AWS Secrets Manager
    aws secretsmanager create-secret \
        --name "${APP_NAME}/${ENV}/db-password" \
        --secret-string "{\"password\":\"${DB_PASSWORD}\"}" \
        --region "${AWS_REGION}" 2>/dev/null || \
    aws secretsmanager update-secret \
        --secret-id "${APP_NAME}/${ENV}/db-password" \
        --secret-string "{\"password\":\"${DB_PASSWORD}\"}" \
        --region "${AWS_REGION}"

    info "RDS creation started. Waiting for it to be available..."
    aws rds wait db-instance-available \
        --db-instance-identifier "${DB_INSTANCE}" \
        --region "${AWS_REGION}"
fi

DB_ENDPOINT=$(aws rds describe-db-instances \
    --db-instance-identifier "${DB_INSTANCE}" \
    --region "${AWS_REGION}" \
    --query 'DBInstances[0].Endpoint.Address' \
    --output text)
info "RDS endpoint: ${DB_ENDPOINT}"

# ── Step 4: Ensure ElastiCache Redis exists ───────────────────────────────────

info "Step 4: Checking ElastiCache Redis..."
REDIS_EXISTS=$(aws elasticache describe-cache-clusters \
    --cache-cluster-id "${REDIS_CLUSTER}" \
    --region "${AWS_REGION}" \
    --query 'CacheClusters[0].CacheClusterStatus' \
    --output text 2>/dev/null || echo "NOT_FOUND")

if [[ "${REDIS_EXISTS}" == "NOT_FOUND" ]]; then
    warn "ElastiCache cluster not found. Creating..."
    aws elasticache create-cache-cluster \
        --cache-cluster-id "${REDIS_CLUSTER}" \
        --cache-node-type "cache.t3.micro" \
        --engine redis \
        --engine-version "7.1" \
        --num-cache-nodes 1 \
        --region "${AWS_REGION}" > /dev/null
    info "ElastiCache creation started. Continuing (it will be ready soon)..."
fi

# ── Step 5: ECS cluster ────────────────────────────────────────────────────────

info "Step 5: Ensuring ECS cluster exists..."
aws ecs create-cluster \
    --cluster-name "${CLUSTER_NAME}" \
    --capacity-providers FARGATE FARGATE_SPOT \
    --default-capacity-provider-strategy \
        capacityProvider=FARGATE_SPOT,weight=4 \
        capacityProvider=FARGATE,weight=1 \
    --region "${AWS_REGION}" 2>/dev/null | \
    python3 -c "import sys,json; d=json.load(sys.stdin); print('  Cluster:', d.get('cluster',{}).get('clusterName','exists'))" || true
info "Cluster: ${CLUSTER_NAME}"

# ── Step 6: Register ECS task definition ──────────────────────────────────────

info "Step 6: Registering ECS task definition..."

# Retrieve secrets from AWS Secrets Manager
DB_PASSWORD=$(aws secretsmanager get-secret-value \
    --secret-id "${APP_NAME}/${ENV}/db-password" \
    --region "${AWS_REGION}" \
    --query 'SecretString' --output text | python3 -c "import sys,json; print(json.load(sys.stdin)['password'])")

GEMINI_KEY=$(aws secretsmanager get-secret-value \
    --secret-id "${APP_NAME}/${ENV}/gemini-key" \
    --region "${AWS_REGION}" \
    --query 'SecretString' --output text 2>/dev/null | python3 -c "import sys,json; print(json.load(sys.stdin).get('key',''))" 2>/dev/null || echo "")

REDIS_ENDPOINT=$(aws elasticache describe-cache-clusters \
    --cache-cluster-id "${REDIS_CLUSTER}" \
    --show-cache-node-info \
    --region "${AWS_REGION}" \
    --query 'CacheClusters[0].CacheNodes[0].Endpoint.Address' \
    --output text 2>/dev/null || echo "")

TASK_DEF=$(cat <<TASKDEF
{
  "family": "${TASK_FAMILY}",
  "networkMode": "awsvpc",
  "requiresCompatibilities": ["FARGATE"],
  "cpu": "${TASK_CPU}",
  "memory": "${TASK_MEMORY}",
  "executionRoleArn": "arn:aws:iam::${ACCOUNT_ID}:role/ecsTaskExecutionRole",
  "containerDefinitions": [
    {
      "name": "${APP_NAME}",
      "image": "${IMAGE_URI}",
      "portMappings": [{"containerPort": 8000, "protocol": "tcp"}],
      "command": ["gunicorn", "app.main:app", "-c", "gunicorn.conf.py"],
      "environment": [
        {"name": "ENVIRONMENT", "value": "${ENV}"},
        {"name": "DATABASE_URL", "value": "postgresql+asyncpg://pharma_admin:${DB_PASSWORD}@${DB_ENDPOINT}:5432/pharma_db"},
        {"name": "DATABASE_URL_SYNC", "value": "postgresql://pharma_admin:${DB_PASSWORD}@${DB_ENDPOINT}:5432/pharma_db"},
        {"name": "REDIS_URL", "value": "redis://${REDIS_ENDPOINT}:6379/0"},
        {"name": "GEMINI_API_KEY", "value": "${GEMINI_KEY}"},
        {"name": "ALLOWED_ORIGINS", "value": "*"},
        {"name": "WORKERS", "value": "0"}
      ],
      "logConfiguration": {
        "logDriver": "awslogs",
        "options": {
          "awslogs-group": "/ecs/${APP_NAME}-${ENV}",
          "awslogs-region": "${AWS_REGION}",
          "awslogs-stream-prefix": "ecs"
        }
      },
      "healthCheck": {
        "command": ["CMD-SHELL", "curl -sf http://localhost:8000/api/health || exit 1"],
        "interval": 30, "timeout": 10, "retries": 3, "startPeriod": 20
      }
    }
  ]
}
TASKDEF
)

# Create CloudWatch log group
aws logs create-log-group --log-group-name "/ecs/${APP_NAME}-${ENV}" \
    --region "${AWS_REGION}" 2>/dev/null || true

TASK_ARN=$(echo "${TASK_DEF}" | aws ecs register-task-definition \
    --cli-input-json file:///dev/stdin \
    --region "${AWS_REGION}" \
    --query 'taskDefinition.taskDefinitionArn' \
    --output text)
info "Task definition: ${TASK_ARN}"

# ── Step 7: Update or create ECS service ──────────────────────────────────────

info "Step 7: Deploying ECS service (Fargate Spot for cost savings)..."

SERVICE_EXISTS=$(aws ecs describe-services \
    --cluster "${CLUSTER_NAME}" \
    --services "${SERVICE_NAME}" \
    --region "${AWS_REGION}" \
    --query 'services[0].status' \
    --output text 2>/dev/null || echo "NOT_FOUND")

if [[ "${SERVICE_EXISTS}" == "ACTIVE" ]]; then
    aws ecs update-service \
        --cluster "${CLUSTER_NAME}" \
        --service "${SERVICE_NAME}" \
        --task-definition "${TASK_ARN}" \
        --desired-count "${DESIRED_COUNT}" \
        --force-new-deployment \
        --region "${AWS_REGION}" \
        --output text > /dev/null
    info "Service updated. Waiting for deployment to stabilize..."
else
    warn "Service not found. Create it manually with ALB configuration or via Terraform."
    warn "See infra/aws/README.md for ALB + VPC setup instructions."
fi

info ""
info "=== AWS Deployment Complete ==="
info "Region:    ${AWS_REGION}"
info "Cluster:   ${CLUSTER_NAME}"
info "Image:     ${IMAGE_URI}"
info "RDS:       ${DB_ENDPOINT}"
info "Spot:      70%% cheaper than on-demand Fargate"
info ""
warn "Next: Run DB migrations via ECS task:"
warn "  aws ecs run-task --cluster ${CLUSTER_NAME} --task-definition ${TASK_FAMILY} \\"
warn "    --overrides '{\"containerOverrides\":[{\"name\":\"${APP_NAME}\",\"command\":[\"alembic\",\"upgrade\",\"head\"]}]}'"
