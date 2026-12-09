# Phase 3.3 — Application EC2 Integration & Deployment Guide

**Target Host:** Application EC2 (`172.31.39.58` / `ip-172-31-39-58.ec2.internal`)  
**Status:** FULLY PREPARED — AWAITING EXPLICIT APPROVAL TO EXECUTE  

> [!WARNING]
> DO NOT EXECUTE THESE COMMANDS UNTIL FORMAL APPROVAL HAS BEEN GRANTED BY THE PROJECT OWNER.
> Prepared for exact copy-paste execution once authorization is confirmed.

---

## 1. Prerequisites Verification (Read-Only)

Run on Application EC2 as `ubuntu`:
```bash
# Verify Apache2 is running
sudo systemctl status apache2

# Verify MySQL server is active and bound to private network
sudo systemctl status mysql
ss -tulpn | grep 3306

# Check memory headroom (2.0 GiB instance)
free -m
```

---

## 2. Install Node.js LTS Environment

```bash
# 1. Install Node.js 20 LTS via NodeSource official repository
curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash -
sudo apt-get install -y nodejs build-essential

# 2. Verify installation
node -v # Expected: v20.x.x
npm -v
```

---

## 3. Directory Structure & CA Certificate Installation

```bash
# 1. Create CloudOps production directories
sudo mkdir -p /opt/cloudops/backend
sudo mkdir -p /var/www/cloudops/dist
sudo mkdir -p /etc/cloudops/certs

# 2. Dedicated service user for backend Express service
sudo useradd --system --no-create-home --shell /usr/sbin/nologin cloudops-backend

# 3. Copy trusted Root CA certificate from Management Node
# (Transferred via secure administrative channel from Management EC2)
sudo cp /tmp/cloudops_ca.crt /etc/cloudops/certs/telemetry_ca.crt
sudo chown root:cloudops-backend /etc/cloudops/certs/telemetry_ca.crt
sudo chmod 644 /etc/cloudops/certs/telemetry_ca.crt
```

---

## 4. Deploy Backend Application

```bash
# Copy backend application source to /opt/cloudops/backend
# Install production dependencies only
cd /opt/cloudops/backend
sudo npm ci --omit=dev

# Set strict ownership
sudo chown -R root:cloudops-backend /opt/cloudops/backend
sudo chmod -R 750 /opt/cloudops/backend
```

---

## 5. Production Environment Configuration (`/etc/cloudops/backend.env`)

Create `/etc/cloudops/backend.env` with `chmod 600`:
```bash
sudo bash -c 'cat << "EOF" > /etc/cloudops/backend.env
NODE_ENV=production
PORT=5000

# Local MySQL Database Connection
DB_HOST=127.0.0.1
DB_PORT=3306
DB_USER=cloudops_app
DB_PASSWORD=<SECURE_MYSQL_PASSWORD_FROM_SECRETS_VAULT>
DB_NAME=cloudops_db

# JWT Cryptographic Secrets (Generated 256-bit hex)
JWT_ACCESS_SECRET=<64_CHAR_HEX_SECRET>
JWT_REFRESH_SECRET=<64_CHAR_HEX_SECRET>

# Frontend Origin for CORS
FRONTEND_ORIGIN=http://APPLICATION_PUBLIC_IP

# Remote Telemetry Integration Parameters
MONITORING_MODE=live
NAGIOS_DATA_SOURCE=remote
PUPPET_DATA_SOURCE=remote
TELEMETRY_BASE_URL=https://172.31.12.154:9090
TELEMETRY_API_KEY=0a8f9c1b2e3d4f5a6b7c8d9e0f1a2b3c4d5e6f7a8b9c0d1e2f3a4b5c6d7e8f9a
TELEMETRY_CA_CERT=/etc/cloudops/certs/telemetry_ca.crt
TELEMETRY_TIMEOUT_MS=5000

# Monitoring Scheduler Configuration
MONITORING_SCHEDULER_ENABLED=true
MONITORING_SCHEDULER_CRON=*/5 * * * *
EOF'

sudo chown root:cloudops-backend /etc/cloudops/backend.env
sudo chmod 600 /etc/cloudops/backend.env
```

---

## 6. Systemd Unit Configuration (`cloudops-backend.service`)

Create `/etc/systemd/system/cloudops-backend.service`:
```bash
sudo bash -c 'cat << "EOF" > /etc/systemd/system/cloudops-backend.service
[Unit]
Description=CloudOps Control Center — Node.js Express Backend
After=network.target mysql.service
Wants=mysql.service

[Service]
Type=simple
User=cloudops-backend
Group=cloudops-backend
WorkingDirectory=/opt/cloudops/backend
EnvironmentFile=/etc/cloudops/backend.env
ExecStart=/usr/bin/node --max-old-space-size=512 src/index.js
Restart=always
RestartSec=5

# Memory and Security Hardening
LimitNOFILE=65536
ProtectSystem=full
ProtectHome=true
PrivateTmp=true
NoNewPrivileges=true

[Install]
WantedBy=multi-user.target
EOF'

sudo systemctl daemon-reload
sudo systemctl enable cloudops-backend.service
sudo systemctl start cloudops-backend.service
```

---

## 7. Apache VirtualHost Reverse Proxy Configuration

Enable required Apache modules:
```bash
sudo a2enmod proxy proxy_http rewrite headers
```

Create `/etc/apache2/sites-available/cloudops.conf`:
```apache
<VirtualHost *:80>
    ServerName APPLICATION_PUBLIC_IP
    ServerAlias 172.31.39.58 ip-172-31-39-58.ec2.internal

    # Serve built React static assets
    DocumentRoot /var/www/cloudops/dist
    <Directory /var/www/cloudops/dist>
        Options -Indexes +FollowSymLinks
        AllowOverride All
        Require all granted
        # React Router fallback
        RewriteEngine On
        RewriteCond %{REQUEST_FILENAME} !-f
        RewriteCond %{REQUEST_FILENAME} !-d
        RewriteCond %{REQUEST_URI} !^/api
        RewriteRule ^ index.html [L]
    </Directory>

    # Reverse proxy API requests to Express backend
    ProxyRequests Off
    ProxyPreserveHost On
    ProxyPass /api http://127.0.0.1:5000/api
    ProxyPassReverse /api http://127.0.0.1:5000/api

    ErrorLog ${APACHE_LOG_DIR}/cloudops_error.log
    CustomLog ${APACHE_LOG_DIR}/cloudops_access.log combined
</VirtualHost>
```

Activate site:
```bash
sudo a2dissite 000-default.conf
sudo a2ensite cloudops.conf
sudo apache2ctl configtest
sudo systemctl reload apache2
```

---

## 8. Verification Commands

```bash
# 1. Verify internal backend health check
curl http://127.0.0.1:5000/api/v1/health

# 2. Verify Apache reverse proxy
curl http://127.0.0.1/api/v1/health

# 3. Test telemetry connectivity to Management EC2 from Application EC2
curl --cacert /etc/cloudops/certs/telemetry_ca.crt \
     -H "Authorization: Bearer 0a8f9c1b2e3d4f5a6b7c8d9e0f1a2b3c4d5e6f7a8b9c0d1e2f3a4b5c6d7e8f9a" \
     https://172.31.12.154:9090/health

# 4. Trigger manual monitoring sync via API
# (Requires JWT accessToken obtained via /api/v1/auth/login)
curl -X POST http://127.0.0.1:5000/api/v1/monitoringSync \
     -H "Authorization: Bearer <JWT_ACCESS_TOKEN>"
```
