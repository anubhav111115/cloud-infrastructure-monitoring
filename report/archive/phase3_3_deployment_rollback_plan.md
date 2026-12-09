# Phase 3.3 — Deployment and Rollback Plan

**Document Status:** PRE-IMPLEMENTATION ASSESSMENT — Planning only. No deployment authorized.  
**Prepared:** 2026-11-25

> [!CAUTION] No deployment actions are to be taken until this plan is reviewed and approved. All steps requiring EC2 access or infrastructure changes require explicit sign-off.

---

## 1. Prerequisites Checklist (Before Any Deployment)

- [ ] EC2 instances are running and reachable (verify via AWS Console, not SSH)
- [ ] Existing Nagios service is operational
- [ ] Existing Puppet service is operational
- [ ] Local `.env` has `TELEMETRY_API_KEY` defined
- [ ] Security group changes reviewed and approved
- [ ] Migration 004 SQL reviewed and tested on local Docker MySQL
- [ ] All local backend Jest tests passing (24/24)
- [ ] All local frontend Vitest tests passing (13/13)
- [ ] All Playwright E2E tests passing (3/3)
- [ ] Production Vite build succeeds (`npm run build`)
- [ ] Git repository is clean (no uncommitted changes)
- [ ] Backup of `cloudops_db` (if it exists on `appserver`) taken

---

## 2. Pre-Deployment Backups

### 2.1 Local Database Backup (Before Applying Migration 004)
```bash
# Run from local machine — Docker container
docker exec cloudops-mysql-test mysqldump \
  -u cloudops_app -p cloudops_db \
  > backup_cloudops_db_before_phase3_3_$(date +%Y%m%d_%H%M%S).sql
```

### 2.2 Application EC2 Configuration Backup
Once SSH is authorized, before any changes:
```bash
# On appserver (172.31.39.58):
sudo cp -r /etc/apache2 /etc/apache2.bak.$(date +%Y%m%d)
sudo cp -r /etc/mysql /etc/mysql.bak.$(date +%Y%m%d)
```

### 2.3 Management EC2 Nagios / Puppet Backup
```bash
# On puppet (172.31.12.154):
sudo cp -r /usr/local/nagios/etc /tmp/nagios_etc_backup_$(date +%Y%m%d)
sudo cp -r /etc/puppetlabs/puppet /tmp/puppet_etc_backup_$(date +%Y%m%d)
```

---

## 3. Deployment Sequence

### Stage 1 — Database (Local Test First, Then Production)

| Step | Action | Rollback |
|:---|:---|:---|
| 1.1 | Apply migration 004 to **local** Docker MySQL; verify all tests still pass | Revert: `DROP TABLE sync_error_logs, monitoring_sync_history;` and remove index |
| 1.2 | Create `cloudops_db` on `appserver` MySQL (see Database Plan §5) | Drop the database |
| 1.3 | Apply all 4 migrations to `cloudops_db` on `appserver` | Restore from backup |
| 1.4 | Verify schema by querying `schema_migrations` table | — |

### Stage 2 — Telemetry Agent on Management EC2

| Step | Action | Rollback |
|:---|:---|:---|
| 2.1 | Upload telemetry agent script to `/opt/cloudops/telemetry_agent.py` on `puppet` | Delete the file |
| 2.2 | Create `/etc/cloudops/telemetry.env` with `TELEMETRY_API_KEY` | Delete the file |
| 2.3 | Generate self-signed TLS certificate bound to `172.31.12.154` | Delete cert and key |
| 2.4 | Create and enable systemd unit `cloudops-telemetry.service` | `systemctl stop cloudops-telemetry.service; systemctl disable cloudops-telemetry.service` |
| 2.5 | Update Management EC2 security group: add inbound TCP 9090 from `172.31.39.58/32` | Revert SG rule |
| 2.6 | Verify agent responds: `curl -k -H "Authorization: Bearer <KEY>" https://172.31.12.154:9090/nagios/status` from `appserver` | — |

### Stage 3 — Backend Adapter Updates

| Step | Action | Rollback |
|:---|:---|:---|
| 3.1 | Install `yaml`, `node-cron`, `axios` in backend: `npm install yaml node-cron axios` | `npm uninstall yaml node-cron axios` |
| 3.2 | Implement `nagiosLiveAdapter.js` with block parser and VPC HTTP fetch | Revert file to fixture-based version |
| 3.3 | Implement `puppetLiveAdapter.js` with YAML parser and VPC HTTP fetch | Revert file |
| 3.4 | Update `monitoringProvider.js` to add `live` mode routing both adapters | Revert `monitoringProvider.js` |
| 3.5 | Add `startAutoSync()` scheduler to `src/index.js` | Remove `startAutoSync()` call |
| 3.6 | Update `monitoringSyncService.js` to write to `sync_error_logs` and `monitoring_sync_history` | Revert service |
| 3.7 | Run all backend tests with `MONITORING_MODE=mock` to confirm no regression | — |

### Stage 4 — Environment Configuration on `appserver`

| Step | Action | Rollback |
|:---|:---|:---|
| 4.1 | Create `/etc/cloudops/backend.env` on `appserver` with all production secrets | Delete file |
| 4.2 | Set `MONITORING_MODE=live`, `NAGIOS_TELEMETRY_URL`, `PUPPET_TELEMETRY_URL`, `TELEMETRY_API_KEY` | Revert to `MONITORING_MODE=mock` |
| 4.3 | Copy CA cert to `/etc/cloudops/vpc_ca.crt` | Delete file |

### Stage 5 — Backend Deployment to `appserver`

| Step | Action | Rollback |
|:---|:---|:---|
| 5.1 | Install Node.js LTS on `appserver` via `nvm` | Uninstall Node.js |
| 5.2 | Clone repository or upload `dist` and `backend` to `/opt/cloudops/` | Delete directory |
| 5.3 | `npm ci --omit=dev` in `backend/` | — |
| 5.4 | Create systemd unit `cloudops-backend.service` with `EnvironmentFile=/etc/cloudops/backend.env` | Stop and disable service |
| 5.5 | Start service: `systemctl start cloudops-backend.service` | `systemctl stop cloudops-backend.service` |
| 5.6 | Health check: `curl http://localhost:5000/api/v1/health` | — |

### Stage 6 — Apache Proxy Configuration via Puppet

| Step | Action | Rollback |
|:---|:---|:---|
| 6.1 | Add Puppet manifest for CloudOps VirtualHost (proxies `/api` to `:5000`, serves `dist/` as static) | Revert Puppet manifest and re-run `puppet agent -t` |
| 6.2 | Update `puppet/modules/apache/init.pp` to enable `proxy`, `proxy_http`, `rewrite` modules | Revert manifest |
| 6.3 | Run `puppet agent -t` on `appserver` to apply manifest | Run `puppet agent -t` with reverted manifest |
| 6.4 | Verify: `curl http://54.165.45.144/api/v1/health` returns 200 (or internal `http://172.31.39.58/api/v1/health`) | — |
| 6.5 | Verify: static frontend served at `http://54.165.45.144/` | — |

### Stage 7 — Post-Deployment Verification

| Check | Expected Result |
|:---|:---|
| `GET /api/v1/health` | `{ "status": "OK" }` |
| `GET /api/v1/servers` (with token) | Returns 2 servers from live Nagios |
| `POST /api/v1/monitoringSync` (SUPER_ADMIN) | Returns sync summary with real counts |
| Nagios source badge on Dashboard | Shows `LIVE` (green) |
| `monitoring_snapshots` table | Growing after each auto-sync cycle |
| Puppet drift detection | Shows `puppet_drift_detected: false` when agents are healthy |
| All 24 backend tests | Still passing (using `MONITORING_MODE=mock`) |

---

## 4. Health Checks

```bash
# Backend process
systemctl status cloudops-backend.service

# Backend health endpoint
curl http://localhost:5000/api/v1/health

# Telemetry agent
curl -k -H "Authorization: Bearer $TELEMETRY_API_KEY" \
  https://172.31.12.154:9090/nagios/status | head -20

# MySQL connectivity
mysql -u cloudops_app -p cloudops_db -e "SELECT version FROM schema_migrations ORDER BY applied_at DESC LIMIT 1;"

# Apache proxy
curl http://localhost/api/v1/health
```

---

## 5. Rollback Procedure

### 5.1 Full Rollback (All Stages)

1. Stop `cloudops-backend.service` on `appserver`
2. Revert `MONITORING_MODE=live` to `MONITORING_MODE=mock` in backend.env
3. Restart backend: `systemctl start cloudops-backend.service`
4. Stop `cloudops-telemetry.service` on `puppet`
5. Revert security group rules (remove inbound TCP 9090)
6. Revert Puppet manifests and run `puppet agent -t` on `appserver`
7. Restore database from backup if data was corrupted

### 5.2 Partial Rollback — Monitoring Mode Only

If live adapters fail but the backend is otherwise healthy:
1. Set `MONITORING_MODE=mock` in environment
2. Restart backend
3. Frontend source badges revert to MOCK — no data loss

### 5.3 Data Recovery

If `cloudops_db` data on `appserver` is corrupted:
1. Drop the database: `DROP DATABASE cloudops_db;`
2. Recreate from backup SQL file
3. Apply any migrations that were applied after the backup

---

## 6. Items Requiring Approval Before Implementation

| Item | Approver Required |
|:---|:---|
| Security group change: add TCP 9090 inbound on Management EC2 | Infrastructure owner / course supervisor |
| Node.js installation on `appserver` | Infrastructure owner |
| Apache VirtualHost configuration change via Puppet | Infrastructure owner |
| Creating `cloudops_db` on production MySQL | Infrastructure owner |
| Generating and storing TLS certificates on Management EC2 | Infrastructure owner |
| EC2 SSH access for deployment steps | Infrastructure owner |
