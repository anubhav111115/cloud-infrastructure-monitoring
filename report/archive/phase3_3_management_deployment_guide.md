# Phase 3.3 — Management EC2 Telemetry Agent Deployment Guide

**Target Host:** Management EC2 (`172.31.12.154` / `ip-172-31-12-154.ec2.internal`)  
**Instance ID:** `i-0a27aa9908ebdc04f` | **VPC:** `vpc-036a2cb9fa3187b62`  
**Status:** FULLY HARDENED & PREPARED — AWAITING EXPLICIT USER AUTHORIZATION TO EXECUTE  

> [!WARNING]
> DO NOT EXECUTE THESE COMMANDS UNTIL FORMAL APPROVAL HAS BEEN GRANTED BY THE PROJECT OWNER.
> All commands below are verified and documented for exact copy-paste execution once authorization is confirmed.

---

## 1. Pre-Deployment Verification (Read-Only)

Run on Management EC2 as `ubuntu`:
```bash
# Verify Nagios Core status file exists and is active
ls -l /usr/local/nagios/var/status.dat

# Verify Puppet last run summary exists
ls -l /opt/puppetlabs/puppet/cache/state/last_run_summary.yaml || ls -l /var/lib/puppet/state/last_run_summary.yaml

# Verify Python 3 version (3.10+ required)
python3 --version

# Verify OpenSSL availability
openssl version
```

---

## 2. Dedicated Service User & Group Setup (TASK 1)

Run with `sudo`:
```bash
# 1. Create dedicated unprivileged system user without login shell or home directory
sudo useradd --system --no-create-home --shell /usr/sbin/nologin cloudops-telemetry

# 2. Add user to supplementary 'nagios' AND 'puppet' groups
# This grants read access to /usr/local/nagios/var/status.dat (nagios group)
# and traversal/read access to /opt/puppetlabs/puppet/cache/state/last_run_summary.yaml (puppet group)
sudo usermod -aG nagios,puppet cloudops-telemetry

# 3. Verify group membership
id cloudops-telemetry
# Expected output: uid=...(cloudops-telemetry) gid=...(cloudops-telemetry) groups=...(cloudops-telemetry),...(nagios),...(puppet)

# 4. Optional POSIX ACL fallback (only required if directory permissions are 0700 root:root):
# sudo setfacl -m u:cloudops-telemetry:rx /opt/puppetlabs/puppet/cache
# sudo setfacl -m u:cloudops-telemetry:rx /opt/puppetlabs/puppet/cache/state
# sudo setfacl -m u:cloudops-telemetry:r /opt/puppetlabs/puppet/cache/state/last_run_summary.yaml
```

---

## 3. Directory Structure & Isolated CA Key Hierarchy (TASK 2)

```bash
# Create application, configuration, and isolated CA directories
sudo mkdir -p /opt/cloudops/bin
sudo mkdir -p /etc/cloudops/ca
sudo mkdir -p /etc/cloudops/certs

# Set root-only permissions on CA private key directory (INACCESSIBLE to telemetry user)
sudo chown -R root:root /etc/cloudops/ca
sudo chmod 700 /etc/cloudops/ca

# Set restrictive permissions on service directories
sudo chown -R root:cloudops-telemetry /opt/cloudops
sudo chown -R root:cloudops-telemetry /etc/cloudops/certs
sudo chmod 750 /opt/cloudops /opt/cloudops/bin
sudo chmod 750 /etc/cloudops/certs
```

---

## 4. TLS Certificate Generation & Strict Key Isolation (TASK 2)

Run on Management EC2 (`172.31.12.154`) with `sudo`:

```bash
# 1. Generate CloudOps Private Root CA (4096-bit RSA)
# CA private key stays in /etc/cloudops/ca/ with 0400 root:root (NEVER leaves Management EC2)
sudo openssl genrsa -out /etc/cloudops/ca/cloudops_ca.key 4096
sudo chmod 400 /etc/cloudops/ca/cloudops_ca.key
sudo chown root:root /etc/cloudops/ca/cloudops_ca.key

# 2. Self-sign Root CA certificate (365 days validity)
sudo openssl req -x509 -new -nodes -key /etc/cloudops/ca/cloudops_ca.key -sha256 -days 365 \
  -out /etc/cloudops/certs/cloudops_ca.crt \
  -subj "/C=US/ST=Virginia/L=Ashburn/O=CloudOps/OU=Security/CN=CloudOps-Internal-Root-CA"
sudo chmod 644 /etc/cloudops/certs/cloudops_ca.crt

# 3. Generate Telemetry Agent Private Key (2048-bit RSA)
sudo openssl genrsa -out /etc/cloudops/certs/telemetry_agent.key 2048
sudo chown root:cloudops-telemetry /etc/cloudops/certs/telemetry_agent.key
sudo chmod 640 /etc/cloudops/certs/telemetry_agent.key

# 4. Create OpenSSL SAN configuration file
cat << 'EOF' > /tmp/san.cnf
[req]
default_bits = 2048
prompt = no
default_md = sha256
req_extensions = req_ext
distinguished_name = dn

[dn]
C = US
ST = Virginia
L = Ashburn
O = CloudOps
OU = Telemetry
CN = 172.31.12.154

[req_ext]
subjectAltName = @alt_names

[alt_names]
IP.1 = 172.31.12.154
DNS.1 = ip-172-31-12-154.ec2.internal
DNS.2 = puppet
EOF

# 5. Generate CSR and sign Agent Certificate
openssl req -new -key /etc/cloudops/certs/telemetry_agent.key -out /tmp/telemetry_agent.csr -config /tmp/san.cnf

sudo openssl x509 -req -in /tmp/telemetry_agent.csr \
  -CA /etc/cloudops/certs/cloudops_ca.crt \
  -CAkey /etc/cloudops/ca/cloudops_ca.key \
  -CAcreateserial -out /etc/cloudops/certs/telemetry_agent.crt \
  -days 365 -sha256 \
  -extfile /tmp/san.cnf -extensions req_ext

sudo chown root:cloudops-telemetry /etc/cloudops/certs/telemetry_agent.crt
sudo chmod 644 /etc/cloudops/certs/telemetry_agent.crt

# Clean up temporary CSR and SAN files
rm -f /tmp/telemetry_agent.csr /tmp/san.cnf
```

---

## 5. Install Telemetry Agent Script (TASK 4)

Transfer `scripts/telemetry_agent.py` to `/opt/cloudops/bin/telemetry_agent.py`:
```bash
sudo chown root:cloudops-telemetry /opt/cloudops/bin/telemetry_agent.py
sudo chmod 750 /opt/cloudops/bin/telemetry_agent.py
```

---

## 6. Environment & Credentials Configuration

Create `/etc/cloudops/telemetry.env` with `0600` permissions:
```bash
sudo bash -c 'cat << "EOF" > /etc/cloudops/telemetry.env
# CloudOps Telemetry Agent Configuration
TELEMETRY_BIND_HOST=172.31.12.154
TELEMETRY_PORT=9090
TELEMETRY_API_KEY=0a8f9c1b2e3d4f5a6b7c8d9e0f1a2b3c4d5e6f7a8b9c0d1e2f3a4b5c6d7e8f9a
TELEMETRY_TLS_CERT=/etc/cloudops/certs/telemetry_agent.crt
TELEMETRY_TLS_KEY=/etc/cloudops/certs/telemetry_agent.key
NAGIOS_STATUS_FILE=/usr/local/nagios/var/status.dat
PUPPET_SUMMARY_FILE=/opt/puppetlabs/puppet/cache/state/last_run_summary.yaml
EOF'

# Enforce strict secret file permissions
sudo chown root:cloudops-telemetry /etc/cloudops/telemetry.env
sudo chmod 600 /etc/cloudops/telemetry.env
```

---

## 7. Hardened Systemd Service Unit (TASK 5)

Create `/etc/systemd/system/cloudops-telemetry.service`:
```bash
sudo bash -c 'cat << "EOF" > /etc/systemd/system/cloudops-telemetry.service
[Unit]
Description=CloudOps Control Center — Secure Telemetry Agent
Documentation=file:///opt/cloudops/bin/telemetry_agent.py
After=network.target nagios.service
Wants=nagios.service

[Service]
Type=simple
User=cloudops-telemetry
Group=cloudops-telemetry
SupplementaryGroups=nagios puppet
EnvironmentFile=/etc/cloudops/telemetry.env
ExecStart=/usr/bin/python3 /opt/cloudops/bin/telemetry_agent.py
Restart=always
RestartSec=5

# Systemd Security Hardening Flags
ProtectSystem=strict
ProtectHome=true
PrivateTmp=true
NoNewPrivileges=true
CapabilityBoundingSet=
AmbientCapabilities=
ProtectKernelTunables=true
ProtectKernelModules=true
ProtectControlGroups=true
MemoryDenyWriteExecute=true
RestrictRealtime=true
RestrictAddressFamilies=AF_INET AF_INET6 AF_UNIX
LockPersonality=true

# Explicit Read-Only Mounts
ReadOnlyPaths=/usr/local/nagios/var /opt/puppetlabs/puppet/cache /var/lib/puppet /etc/cloudops/certs

[Install]
WantedBy=multi-user.target
EOF'

# Reload systemd daemon
sudo systemctl daemon-reload
```

---

## 8. Service Activation & Verification

```bash
# Enable and start the telemetry agent service
sudo systemctl enable cloudops-telemetry.service
sudo systemctl start cloudops-telemetry.service

# Check service status
sudo systemctl status cloudops-telemetry.service

# Check listening socket (should show 172.31.12.154:9090 LISTEN)
ss -tulpn | grep 9090
```

---

## 9. Post-Deployment Verification Commands

Run locally on Management EC2:
```bash
# 1. Test Health endpoint (unauthenticated)
curl -k https://172.31.12.154:9090/health

# 2. Test Nagios endpoint with Bearer authentication
curl -k -H "Authorization: Bearer 0a8f9c1b2e3d4f5a6b7c8d9e0f1a2b3c4d5e6f7a8b9c0d1e2f3a4b5c6d7e8f9a" \
  https://172.31.12.154:9090/nagios/status | head -n 30

# 3. Test Puppet endpoint with Bearer authentication
curl -k -H "Authorization: Bearer 0a8f9c1b2e3d4f5a6b7c8d9e0f1a2b3c4d5e6f7a8b9c0d1e2f3a4b5c6d7e8f9a" \
  https://172.31.12.154:9090/puppet/summary

# 4. Test unauthorized request rejection (must return 401)
curl -k -I https://172.31.12.154:9090/nagios/status
```

---

## 10. Rollback Procedure

If any issue arises during deployment:
```bash
# 1. Stop and disable service
sudo systemctl stop cloudops-telemetry.service
sudo systemctl disable cloudops-telemetry.service

# 2. Remove systemd service unit
sudo rm -f /etc/systemd/system/cloudops-telemetry.service
sudo systemctl daemon-reload

# 3. Remove application binaries and credentials
sudo rm -rf /opt/cloudops /etc/cloudops

# 4. Remove dedicated service user
sudo userdel cloudops-telemetry
```
