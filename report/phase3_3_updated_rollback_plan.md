# Phase 3.3 — Comprehensive AWS Rollback Plan

**Target Infrastructure:** Management EC2 (`172.31.12.154`) & Application EC2 (`172.31.39.58`)  
**Status:** FULLY PREPARED — STANDBY CONTINGENCY PROCEDURE  

---

## 1. Rollback Trigger Criteria

A rollback must be initiated immediately if any of the following conditions occur during deployment:
1. `cloudops-telemetry.service` fails to bind or exits with crash loop on Management EC2.
2. Inbound Security Group rule permits traffic from outside `172.31.39.58/32`.
3. Nagios Core or Puppet Server service on Management node stops responding.
4. Application EC2 backend fails health check (`GET /api/v1/health`) for > 3 consecutive minutes.
5. Telemetry authentication fails continuously (`HTTP 401`) and cannot be resolved by token re-issuance.
6. Memory pressure on Application EC2 (`t3.small`) causes MySQL or Apache OOM (Out of Memory) kills.

---

## 2. Emergency Rollback Stages

### Stage 1: Security Group Rule Reversion (AWS Console or CLI)
If any network anomaly occurs, revoke the inbound TCP 9090 rule on Management EC2 immediately:
- **Action:** Delete inbound rule: `TCP 9090 from 172.31.39.58/32`.
- **Effect:** Instantly severs external/internal access to the telemetry port.

### Stage 2: Management EC2 Telemetry Agent Rollback
Run on Management EC2 (`172.31.12.154`):
```bash
# 1. Stop and disable the telemetry service
sudo systemctl stop cloudops-telemetry.service
sudo systemctl disable cloudops-telemetry.service

# 2. Remove the systemd service file
sudo rm -f /etc/systemd/system/cloudops-telemetry.service
sudo systemctl daemon-reload
sudo systemctl reset-failed

# 3. Remove application binaries and credentials
sudo rm -rf /opt/cloudops /etc/cloudops

# 4. Remove dedicated service account
sudo userdel cloudops-telemetry

# 5. Verify existing Nagios and Puppet services remain unaffected
sudo systemctl status nagios.service
sudo systemctl status puppetserver.service
```

### Stage 3: Application EC2 Backend & Apache Rollback
Run on Application EC2 (`172.31.39.58`):
```bash
# 1. Stop backend service
sudo systemctl stop cloudops-backend.service
sudo systemctl disable cloudops-backend.service
sudo rm -f /etc/systemd/system/cloudops-backend.service
sudo systemctl daemon-reload

# 2. Restore previous Apache VirtualHost
sudo a2dissite cloudops.conf
sudo a2ensite 000-default.conf
sudo apache2ctl configtest
sudo systemctl reload apache2

# 3. Revert to mock telemetry mode if backend must remain running locally:
# In /etc/cloudops/backend.env set:
# MONITORING_MODE=mock
# NAGIOS_DATA_SOURCE=fixture
# PUPPET_DATA_SOURCE=fixture
```

### Stage 4: Database Rollback (Application EC2 MySQL)
```bash
# Drop production database if corrupted and restore from pre-deployment snapshot
sudo mysql -u root -p -e "DROP DATABASE IF EXISTS cloudops_db;"
# Recreate empty database if necessary:
sudo mysql -u root -p -e "CREATE DATABASE cloudops_db CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;"
```

---

## 3. Post-Rollback Infrastructure State

Following execution of these rollback steps:
- Management node is restored to pristine baseline state (Puppet Server + Nagios Core only).
- No listening sockets remain on port 9090.
- Application node returns to serving default Apache index page.
- MySQL server is restored to clean state.
- Zero leftover user accounts or secret files remain on the filesystem.
