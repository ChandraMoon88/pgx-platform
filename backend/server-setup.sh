#!/usr/bin/env bash

set -euo pipefail

REMOTE_DIR="/opt/pgx"
SWAP_SIZE_GB=2

echo "==> Updating system packages"
apt-get update -y
apt-get upgrade -y

echo "==> Installing Docker"
if ! command -v docker >/dev/null 2>&1; then
  curl -fsSL https://get.docker.com | sh
  systemctl enable docker
  systemctl start docker
else
  echo "    Docker already installed — skipping"
fi

echo "==> Verifying Docker Compose plugin"
docker compose version || { echo "docker compose plugin missing — install docker-compose-plugin"; exit 1; }

echo "==> Configuring firewall (UFW)"
apt-get install -y ufw
ufw allow 22/tcp    comment "SSH"
ufw allow 80/tcp    comment "HTTP"
ufw allow 443/tcp   comment "HTTPS (self-signed, IP-only)"
ufw --force enable
ufw status verbose

echo "==> Installing fail2ban (SSH brute-force protection)"
apt-get install -y fail2ban
systemctl enable fail2ban
systemctl start fail2ban

echo "==> Setting up swap (${SWAP_SIZE_GB}GB)"
if [ ! -f /swapfile ]; then
  fallocate -l "${SWAP_SIZE_GB}G" /swapfile
  chmod 600 /swapfile
  mkswap /swapfile
  swapon /swapfile
  echo "/swapfile none swap sw 0 0" >> /etc/fstab
  echo "    Swap created"
else
  echo "    Swap already exists — skipping"
fi

echo "==> Creating app directory"
mkdir -p "${REMOTE_DIR}/backend" "${REMOTE_DIR}/frontend/dist"

echo "==> Configuring Docker log rotation"
cat > /etc/docker/daemon.json <<'EOF'
{
  "log-driver": "json-file",
  "log-opts": {
    "max-size": "10m",
    "max-file": "3"
  }
}
EOF
systemctl restart docker

echo ""
echo "==> Server setup complete."
echo "    App directory: ${REMOTE_DIR}"
echo "    Next: run ./deploy.sh from your local machine to push the app."
echo "    Optional: run ssl-setup.sh on this server if you want self-signed HTTPS."
