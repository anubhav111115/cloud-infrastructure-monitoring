# Phase 3.3 — Integration Gap Analysis

**Document Status:** PRE-IMPLEMENTATION ASSESSMENT  
**Prepared:** 2026-11-25  
**Basis:** Existing repository code, `infrastructure_inventory.local.md`, Phase 3.1/3.2 reports.

---

## 1. Gap Analysis Table

| Integration Area | Currently Implemented | Missing for Real AWS Telemetry |
|:---|:---|:---|
| **Nagios data retrieval** | `nagiosAdapter.js` reads a local `.dat` fixture file | • A lightweight HTTP telemetry agent running **on the Management EC2** that serves `/nagios/status` over HTTPS within the VPC<br>• OR a secure SSH tunnel mechanism during sync (not recommended for production)<br>• The backend Nagios adapter must call this HTTP endpoint instead of reading a local file |
| **Puppet data retrieval** | `puppetAdapter.js` reads a local JSON fixture file | • Puppet's `last_run_summary.yaml` reader or PuppetDB REST API (`http://172.31.12.154:8080`) must be exposed as an authenticated endpoint within the VPC<br>• The backend Puppet adapter must call this endpoint and parse YAML or JSON |
| **Secure VPC transport** | None | • HTTPS with a self-signed or private CA certificate between the backend (running locally or on `appserver`) and the telemetry endpoints on `puppet` EC2<br>• Shared API-key or HMAC-signed request authentication |
| **Backend adapter network calls** | Adapters read local files synchronously | • Both adapters must replace local file reads with authenticated `fetch`/`axios` calls to the Management EC2 VPC endpoint |
| **MonitoringProvider live mode** | `MONITORING_MODE=mock|nagios|puppet` — all use local fixtures | • A new mode `live` that routes both Nagios and Puppet calls to real EC2 endpoints, or separate `nagios_live` / `puppet_live` modes |
| **Synchronization scheduling** | Manual trigger via `POST /api/v1/monitoringSync` only | • A cron-based or interval-based automatic sync (e.g., every 5 minutes) using `node-cron` or a simple `setInterval` on backend startup when `MONITORING_MODE=live` |
| **Duplicate prevention** | `ON DUPLICATE KEY UPDATE` on all upsert operations | ✅ Already implemented — no gap |
| **State-change incident creation** | Mock adapter creates one static incident | • Automated incident INSERT when a service transitions to `WARNING`/`CRITICAL` based on comparison with the previous persisted state |
| **Historical snapshots** | Mock adapter generates 7 static time points | • Real `monitoring_snapshots` rows written on every sync cycle from actual Nagios perfdata |
| **Frontend source indicators** | `MonitoringSourceIndicator` shows MOCK/LIVE/UNKNOWN from API `source` field | ✅ Already implemented — backend just needs to return `'nagios_live'` or `'puppet_live'` as the source string |
| **Puppet run metadata columns** | Migration 003 adds `puppet_last_run_at`, `puppet_run_status`, `puppet_changed_resources`, `puppet_failed_resources`, `puppet_drift_detected`, `puppet_report_summary`, `telemetry_updated_at` | ✅ Schema ready — adapter just needs to populate these from real `last_run_summary.yaml` |
| **Synchronization error logging** | No error log table | • A `sync_error_logs` table (or `activity_logs` extension) to record adapter failures, timestamps, and error messages |
| **EC2 telemetry agent** | Not installed on either EC2 | • A minimal Node.js or Python HTTP server on Management EC2 (port e.g. 9090) that reads and returns Nagios `status.dat` and Puppet `last_run_summary.yaml` via authenticated endpoints |
| **Environment variables** | `MONITORING_MODE`, `DB_*`, `JWT_*` configured | • `NAGIOS_TELEMETRY_URL`, `PUPPET_TELEMETRY_URL`, `TELEMETRY_API_KEY` (or equivalent) needed for live mode |
| **Node.js on EC2** | Not installed on `appserver` or `puppet` | • Required if the backend is deployed to `appserver` or if the telemetry agent is Node.js-based |
| **Apache proxy modules** | `apache2` on `appserver` serving static HTML | • `proxy`, `proxy_http`, `rewrite` modules not yet enabled; VirtualHost for `/var/www/cloudops/dist` and `/api` proxy not yet written as a Puppet manifest |
| **Production MySQL database** | `cloudops_db` does not exist on `appserver` MySQL | • Database, tables, and application user must be created on `172.31.39.58:3306` before backend deployment |
| **Secret management** | Local `.env` only | • AWS Secrets Manager, Parameter Store, or at minimum environment-injected secrets in EC2 instance at deploy time |

---

## 2. Adapter Gap Detail

### 2.1 Nagios Adapter

**Current behaviour:**  
```js
// nagiosAdapter.js (current)
function readFixture() {
  const fixturePath = path.resolve(__dirname, '../../tests/fixtures/monitoring/nagios_status_sample.dat');
  return fs.readFileSync(fixturePath, 'utf-8');
}
```
Reads a local 7-line semicolon-delimited fixture.

**Real Nagios `status.dat` format** (block-based):
```
hoststatus {
    host_name=appserver
    current_state=0
    plugin_output=PING OK - Packet loss = 0%, RTA = 0.74 ms
    performance_data=rta=0.744ms;3000.000;5000.000;0; pl=0%;80;100;;
    last_check=1748000000
    ...
}
servicestatus {
    host_name=appserver
    service_description=HTTP Web Server
    current_state=0
    plugin_output=HTTP OK: HTTP/1.1 200 OK - 1234 bytes in 0.045 second response time
    performance_data=time=0.045s;;;0.000000 size=1234B;;;0
    ...
}
```
**Gap:** The existing parser splits on `;` — it cannot parse block-based `status.dat`. A proper block parser must be written.

### 2.2 Puppet Adapter

**Current behaviour:**  
Reads a JSON fixture with pre-defined fields (`node`, `status`, `last_run`, etc.).

**Real Puppet data source — `last_run_summary.yaml`:**
```yaml
version:
  config: 1748000000
  puppet: "9.0.24.1"
resources:
  changed: 0
  failed: 0
  total: 15
time:
  last_run: 1748000000
status: unchanged
```
**Gap:** Puppet's native report format is YAML, not JSON. The adapter must parse YAML (requires `js-yaml` or `yaml` npm package) and map fields differently.

---

## 3. Missing Permissions

| Permission | Current State | Needed for Phase 3.3 |
|:---|:---|:---|
| `monitoring:sync` | ✅ Exists, used by sync endpoint | ✅ Already seeded |
| `infrastructure:remediate` | ✅ Exists in schema | Needs backend handler for Puppet forced run |
| `monitoring:configure` | ❌ Missing | Needed for admin to change `MONITORING_MODE` via UI (optional) |

---

## 4. Missing npm Packages

| Package | Purpose | Currently installed |
|:---|:---|:---|
| `node-cron` | Scheduled auto-sync | ❌ Not in `package.json` |
| `yaml` or `js-yaml` | Puppet YAML report parsing | ❌ Not in `package.json` |
| `axios` | HTTP calls to VPC telemetry endpoint | ❌ Not in backend `package.json` (frontend has it) |
| `https` (Node built-in) | TLS for VPC calls | ✅ Built-in |

---

## 5. Missing Database Objects

| Object | Required for | Current State |
|:---|:---|:---|
| `sync_error_logs` table | Recording adapter/sync failures | ❌ Missing |
| `monitoring_sync_history` table | Tracking sync run timestamps, counts, source | ❌ Missing |
| Index on `monitoring_snapshots (server_id, captured_at)` | Efficient metric queries | ❌ Missing |
| `monitoring:sync` permission seed | RBAC for sync endpoint | ✅ Exists as `monitoring:sync` via code — **verify in DB** |

---

## 6. Priority Order for Gap Closure

1. Write a real `status.dat` block parser (replaces the semicolon parser)  
2. Write a YAML reader for Puppet `last_run_summary.yaml`  
3. Create a minimal HTTP telemetry agent on Management EC2  
4. Update both adapters to call the VPC endpoint instead of local files  
5. Add authentication (shared API key) to telemetry endpoint  
6. Add `sync_error_logs` migration (004)  
7. Add `node-cron` auto-sync when `MONITORING_MODE=live`  
8. Configure environment variables on EC2  
9. Deploy backend to `appserver` with Puppet manifest updates  
10. Enable Apache proxy modules and add CloudOps VirtualHost  
