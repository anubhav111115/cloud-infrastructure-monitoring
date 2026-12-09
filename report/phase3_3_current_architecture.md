# Phase 3.3 — Current Architecture Baseline

**Document Status:** PRE-IMPLEMENTATION ASSESSMENT — Read-only. No AWS access performed.  
**Prepared:** 2026-11-25  
**Repository:** `C:\Academic Projects\Devops Project\Cloud-Infrastructure-Monitoring\`

---

## 1. AWS Infrastructure (Verified from `infrastructure_inventory.local.md`)

| Attribute | Management Node (`Management`) | Application Node (`INT333-Application-Server`) |
|:---|:---|:---|
| **Instance ID** | `MANAGEMENT_INSTANCE_ID` | `APPLICATION_INSTANCE_ID` |
| **Instance Type** | `c7i-flex.large` | `t3.small` |
| **VPC ID** | `vpc-036a2cb9fa3187b62` | `vpc-036a2cb9fa3187b62` |
| **Private DNS** | `ip-172-31-12-154.ec2.internal` | `ip-172-31-39-58.ec2.internal` |
| **Role** | Puppet Server 9 · Nagios Core 4.5.9 | Apache Web Server · MySQL 8.0.46 |
| **OS** | Ubuntu 24.04.5 LTS | Ubuntu 24.04.5 LTS |
| **Private IPv4** | `172.31.12.154` | `172.31.39.58` |
| **Public IPv4** | `MANAGEMENT_PUBLIC_IP` *(Historical: `MANAGEMENT_PUBLIC_IP`)* | `APPLICATION_PUBLIC_IP` *(Historical: `APPLICATION_PUBLIC_IP`)* |
| **RAM** | 3.7 GiB (JVM Heap 1 GB for Puppet) | 1.9 GiB |
| **Disk** | 19 GiB (≈16 GiB free) | 19 GiB (≈17 GiB free) |
| **Active Services** | `puppetserver` (8140), `nagios`, `apache2` (80) | `apache2` (80), `mysql` (3306 on private IP) |
| **SSH Key** | `int333-key.pem` | `int333-key.pem` |

> [!NOTE] Infrastructure parameters reflect the latest AWS Console session (`vpc-036a2cb9fa3187b62`, `us-east-1`). Public IPs are dynamic without Elastic IPs and update across stop/start cycles.

---

## 2. VPC Network Topology

```
Internet
    │
    ├── MANAGEMENT_PUBLIC_IP (Management EC2 — public)
    │       172.31.12.154 (private)
    │       ├── puppetserver :8140 (inbound from appserver only)
    │       ├── nagios :80 (admin UI — not public in plan)
    │       ├── telemetry agent :9090 (inbound from appserver only)
    │       └── apache2 :80 (Nagios CGI)
    │
    └── APPLICATION_PUBLIC_IP (Application EC2 — public)
            172.31.39.58 (private)
            ├── apache2 :80 (served content)
            └── mysql :3306 (private IP binding only)

Internal VPC ping: avg 0.74–0.96 ms (verified)
```

---

## 3. Local Application Stack (Verified — Phase 2.3 / 3.1 / 3.2 PASS)

### Backend (`backend/`)
| Component | File | Status |
|:---|:---|:---|
| Express ES-Module API | `src/index.js` | ✅ Running on port 5000 |
| JWT Auth + Refresh Token Rotation | `src/routes/auth.js` | ✅ 24 backend tests passing |
| RBAC with 3 roles / 13 permissions | `src/middleware/authorization.js` | ✅ |
| Mock monitoring adapter | `src/adapters/monitoring/mockMonitoringAdapter.js` | ✅ Static data |
| Nagios adapter | `src/adapters/monitoring/nagiosAdapter.js` | ✅ Reads local `.dat` fixture |
| Puppet adapter | `src/adapters/monitoring/puppetAdapter.js` | ✅ Reads local JSON fixture |
| MonitoringProvider (mode selector) | `src/adapters/monitoring/monitoringProvider.js` | ✅ `MONITORING_MODE` env |
| Monitoring persistence service | `src/services/monitoring/monitoringPersistenceService.js` | ✅ Upsert to MySQL |
| Monitoring sync service | `src/services/monitoring/monitoringSyncService.js` | ✅ |
| Protected sync endpoint | `src/routes/monitoringSync.js` | ✅ `POST /api/v1/monitoringSync` |
| Servers / Services / Incidents / Metrics APIs | Various routes | ✅ |

### Frontend (`frontend/`)
| Component | Status |
|:---|:---|
| React 18 + Vite + Tailwind CSS | ✅ |
| Authentication context + protected routes | ✅ |
| Dashboard with KPI cards + Recharts line chart | ✅ |
| Servers, Services, Incidents, Metrics pages | ✅ |
| `MonitoringSourceIndicator` (MOCK/LIVE/UNKNOWN badge) | ✅ |
| `MonitoringSyncButton` with RBAC enforcement | ✅ |
| Vitest 13/13 · Playwright E2E 3/3 | ✅ |

### Local Database (Docker MySQL 8.4 on port 3307)
| Table | Purpose |
|:---|:---|
| `roles`, `permissions`, `role_permissions` | RBAC |
| `admin_users`, `user_sessions`, `login_attempts` | Authentication |
| `password_reset_tokens`, `email_verification_tokens` | Security flows |
| `activity_logs` | Audit |
| `servers` | Infrastructure inventory (+ monitoring columns from migration 003) |
| `monitored_services` | Service check results |
| `incidents` | Active and resolved incidents |
| `monitoring_snapshots` | Historical time-series data |
| `schema_migrations` | Migration tracking |

---

## 4. Monitoring Mode — Current vs. Target

| `MONITORING_MODE` | Data Source | Current State |
|:---|:---|:---|
| `mock` (default) | `mockMonitoringAdapter.js` — static hardcoded values | ✅ Fully operational |
| `nagios` | `nagiosAdapter.js` — reads local fixture `.dat` file | ✅ Works with fixture only |
| `puppet` | `puppetAdapter.js` — reads local fixture JSON file | ✅ Works with fixture only |
| `live` / `aws` | Real Nagios `status.dat` on EC2 / PuppetDB API | ❌ **NOT IMPLEMENTED** |

---

## 5. Existing Infrastructure Scripts (from `scripts/` directory — verified in audit)

| Script | Purpose | Current Use |
|:---|:---|:---|
| `nagios_status.sh` | `awk` parser for `/usr/local/nagios/var/status.dat` | Runs on Management EC2 locally only |
| `force_check.sh` | Writes to Nagios external command FIFO | Runs on Management EC2 locally only |
| `check_services.sh` | Service health inspection | Runs on Management EC2 locally only |
| `server_status.sh` | Host status inspection | Runs on Management EC2 locally only |

> [!IMPORTANT] No script currently exposes Nagios or Puppet data as an HTTP API endpoint. All scripts require direct SSH or local shell access — the primary gap for Phase 3.3.

---

## 6. Nagios Configuration (from repository `nagios/` — verified in audit)

- **Host monitored:** `appserver` at `172.31.39.58`
- **Checks configured:** `check-host-alive` (PING), `check_http` (port 80), `check_tcp!3306` (MySQL)
- **Status file path:** `/usr/local/nagios/var/status.dat`
- **External commands FIFO:** `/usr/local/nagios/var/rw/nagios.cmd`
- **Chaos validation completed:** Apache HARD CRITICAL + Puppet remediation verified, MySQL HARD CRITICAL + Puppet remediation verified, idempotency confirmed.

---

## 7. Puppet Manifests (from repository `puppet/` — verified in audit)

- `site.pp` → classifies `appserver`: `include apache`, `include mysql`
- `apache/init.pp` → manages `apache2` package/service, `/var/www/html/index.html`
- `mysql/init.pp` → manages `mysql-server`, enforces private IP binding

> [!NOTE] The Apache manifest does not yet include a CloudOps VirtualHost or proxy configuration. This is documented as a future Puppet task.

---

## 8. Summary Status

| Area | Phase 3.3 Readiness |
|:---|:---|
| Backend adapter framework | ✅ Modular — ready for real data sources |
| Frontend monitoring pages | ✅ Ready to consume real API data |
| MySQL schema | ✅ 003 migration adds all needed columns |
| Nagios → HTTP bridge | ❌ Missing |
| Puppet → HTTP bridge | ❌ Missing |
| Secure VPC telemetry transport | ❌ Missing |
| EC2 Node.js / API agent | ❌ Not installed on `appserver` or `puppet` |
| Apache proxy configuration | ❌ Not deployed on `appserver` |
| Environment variables for live mode | ❌ Not configured |
| Secret management | ❌ Not configured |
