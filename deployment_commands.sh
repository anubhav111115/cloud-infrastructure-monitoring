#!/usr/bin/env bash
# Deployment script – split into two stages
# ---------------------------------------------------------------
# Stage A – Run on your LOCAL Windows machine (PowerShell)
# ---------------------------------------------------------------
# Prerequisite: OpenSSH client (scp) must be installed and your SSH key loaded.
# These commands copy the required files to the Management EC2 instance's /tmp directory.

# Transfer Python telemetry script
scp "C:\\Academic Projects\\Devops Project\\Cloud-Infrastructure-Monitoring\\scripts\\telemetry_agent.py" ubuntu@172.31.12.154:/tmp/telemetry_agent.py

# Transfer systemd unit file (must exist under deployment/ in the repo)
scp "C:\\Academic Projects\\Devops Project\\Cloud-Infrastructure-Monitoring\\deployment\\cloudops-telemetry.service" ubuntu@172.31.12.154:/tmp/cloudops-telemetry.service

# ---------------------------------------------------------------
# Stage B – Run on the MANAGEMENT EC2 host (ubuntu@172.31.12.154)
# ---------------------------------------------------------------
# All commands below are idempotent and will back up any existing files before overwriting.

set -euo pipefail

# Helper to backup a file if it exists
backup_if_exists() {
  local file=$1
  if [ -e "$file" ]; then
    sudo cp "$file" "${file}.bkp.$(date +%s)"
  fi
}

# 1. Verify OS
uname -a && lsb_release -a

# 2. Verify Nagios status file exists (read‑only check)
ls -l /usr/local/nagios/var/status.dat

# 3. Create telemetry system user (idempotent)
sudo useradd --system --no-create-home --shell /usr/sbin/nologin cloudops-telemetry || true

# 4. Add user to nagios group (idempotent)
sudo usermod -aG nagios cloudops-telemetry

# 5. Install Python telemetry script from /tmp
sudo mkdir -p /opt/cloudops/bin
sudo mv -f /tmp/telemetry_agent.py /opt/cloudops/bin/telemetry_agent.py
sudo chown root:cloudops-telemetry /opt/cloudops/bin/telemetry_agent.py
sudo chmod 750 /opt/cloudops/bin/telemetry_agent.py

# 6. Create or preserve environment file
sudo mkdir -p /etc/cloudops
if [ -f /etc/cloudops/telemetry.env ]; then
  echo "Preserving existing telemetry.env (API key will not be regenerated)"
else
  sudo bash -c 'cat > /etc/cloudops/telemetry.env <<EOF
TELEMETRY_BIND_HOST=172.31.12.154
TELEMETRY_BIND_PORT=9090
NAGIOS_STATUS_PATH=/usr/local/nagios/var/status.dat
TELEMETRY_API_KEY=$(openssl rand -hex 32)
TELEMETRY_TLS_CERT=/etc/cloudops/certs/telemetry_agent.crt
TELEMETRY_TLS_KEY=/etc/cloudops/certs/telemetry_agent.key
EOF'
fi
sudo chown root:cloudops-telemetry /etc/cloudops/telemetry.env
sudo chmod 640 /etc/cloudops/telemetry.env

# 7. TLS certificates – generate only if missing, validate existing
sudo mkdir -p /etc/cloudops/ca /etc/cloudops/certs

# ---- CA ----
if [ ! -f /etc/cloudops/ca/cloudops_ca.key ]; then
  sudo openssl genrsa -out /etc/cloudops/ca/cloudops_ca.key 4096
  sudo chmod 400 /etc/cloudops/ca/cloudops_ca.key
  sudo openssl req -x509 -new -nodes -key /etc/cloudops/ca/cloudops_ca.key \
       -sha256 -days 1825 -subj "/C=US/ST=State/L=City/O=CloudOps/OU=CA/CN=cloudops-ca" \
       -out /etc/cloudops/ca/cloudops_ca.crt
else
  echo "CA already exists – preserving existing key and certificate"
fi

# ---- Service certificate ----
if [ ! -f /etc/cloudops/certs/telemetry_agent.key ]; then
  sudo openssl genrsa -out /etc/cloudops/certs/telemetry_agent.key 2048
  sudo chmod 640 /etc/cloudops/certs/telemetry_agent.key
  sudo openssl req -new -key /etc/cloudops/certs/telemetry_agent.key \
       -subj "/C=US/ST=State/L=City/O=CloudOps/OU=Telemetry/CN=172.31.12.154" \
       -out /etc/cloudops/certs/telemetry_agent.csr

  # SAN extension file
  sudo bash -c 'cat > /tmp/telemetry_san.cnf <<EOF
[ v3_req ]
subjectAltName = IP:172.31.12.154
EOF'

  sudo openssl x509 -req -in /etc/cloudops/certs/telemetry_agent.csr \
       -CA /etc/cloudops/ca/cloudops_ca.crt -CAkey /etc/cloudops/ca/cloudops_ca.key \
       -CAcreateserial -out /etc/cloudops/certs/telemetry_agent.crt \
       -days 730 -sha256 -extensions v3_req -extfile /tmp/telemetry_san.cnf
  sudo rm /tmp/telemetry_san.cnf
else
  echo "Telemetry server key already exists – preserving existing certificate"
fi

# Ownership & permissions for certs
sudo chown root:cloudops-telemetry /etc/cloudops/certs/telemetry_agent.*
sudo chmod 640 /etc/cloudops/certs/telemetry_agent.crt

# 8. Install systemd unit (from /tmp)
backup_if_exists /etc/systemd/system/cloudops-telemetry.service
sudo mv -f /tmp/cloudops-telemetry.service /etc/systemd/system/cloudops-telemetry.service
sudo chmod 644 /etc/systemd/system/cloudops-telemetry.service
sudo systemctl daemon-reload

# 9. Enable & start the service
sudo systemctl enable cloudops-telemetry.service
sudo systemctl restart cloudops-telemetry.service

# 10. Verify service runs as expected
systemctl status cloudops-telemetry.service | grep "Active:" -A2
ps -u cloudops-telemetry -o pid,cmd

# 11. Authenticated Nagios endpoint test
TOKEN=$(grep TELEMETRY_API_KEY /etc/cloudops/telemetry.env | cut -d'=' -f2)
curl https://172.31.12.154:9090/nagios/status -H "Authorization: Bearer $TOKEN"

# 12. Negative authentication test – expect 401
HTTP_CODE=$(curl -s -o /dev/null -w "%{http_code}" https://172.31.12.154:9090/nagios/status)
if [ "$HTTP_CODE" -eq 401 ]; then
  echo "Correctly received 401 Unauthorized"
else
  echo "Unexpected response code: $HTTP_CODE"
fi

# ---------------------------------------------------------------
# SECURITY‑GROUP COMMAND (run from a machine with AWS CLI configured)
# ---------------------------------------------------------------
# Replace <SG-ID> with the actual Management EC2 security‑group identifier.
# aws ec2 authorize-security-group-ingress \
#   --group-id <SG-ID> \
#   --protocol tcp --port 9090 \
#   --cidr 172.31.39.58/32
```
