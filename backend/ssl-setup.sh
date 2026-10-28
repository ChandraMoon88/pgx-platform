#!/usr/bin/env bash
#
# ssl-setup.sh — Self-signed TLS certificate for an IP-only deployment.
#
# Why self-signed instead of Let's Encrypt:
#   Let's Encrypt (certbot) only issues certificates for domain names it can
#   verify via DNS or HTTP challenge on that domain. It CANNOT issue a
#   certificate for a bare IP address like 159.89.175.248. Since this
#   deployment has no domain, a self-signed cert is the only option for
#   enabling HTTPS. Browsers will show a "not secure" / untrusted-certificate
#   warning that users must click through — that's expected and unavoidable
#   without a domain.
#
# If you later point a domain at this server, re-run certbot instead and
# switch the nginx.conf / docker-compose.prod.yml cert paths accordingly.
#
# Usage (on the server, as root or with sudo):
#   ./ssl-setup.sh [IP_ADDRESS]
#
# Defaults to 159.89.175.248 if no argument is given.

set -euo pipefail

SERVER_IP="${1:-159.89.175.248}"
CERT_DIR="/etc/pgx/ssl"
DAYS_VALID=825   # ~2.25 years, safely under the 825-day max some clients enforce

echo "==> Generating self-signed certificate for IP: ${SERVER_IP}"
mkdir -p "${CERT_DIR}"

openssl req -x509 -nodes \
  -newkey rsa:2048 \
  -keyout "${CERT_DIR}/key.pem" \
  -out "${CERT_DIR}/cert.pem" \
  -days "${DAYS_VALID}" \
  -subj "/CN=${SERVER_IP}" \
  -addext "subjectAltName=IP:${SERVER_IP}"

chmod 600 "${CERT_DIR}/key.pem"
chmod 644 "${CERT_DIR}/cert.pem"

echo "==> Certificate written to:"
echo "      ${CERT_DIR}/cert.pem"
echo "      ${CERT_DIR}/key.pem"
echo ""
echo "Next steps:"
echo "  1. In docker-compose.prod.yml, uncomment the two SSL volume mount lines"
echo "     under the 'nginx' service (already pointed at ${CERT_DIR})."
echo "  2. In nginx/nginx.conf, uncomment: listen 443 ssl http2; and the"
echo "     ssl_certificate / ssl_certificate_key / ssl_protocols / ssl_ciphers lines."
echo "  3. Add '443:443' to the nginx service ports if not already present."
echo "  4. Restart: docker compose -f docker-compose.prod.yml up -d --force-recreate nginx"
echo ""
echo "Browsers will warn that this certificate is untrusted (expected for"
echo "self-signed / IP-only certs). Visitors must accept the warning to proceed."
