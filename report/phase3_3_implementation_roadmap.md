# Phase 3.3 — Implementation Roadmap

**Document Status:** PRE-IMPLEMENTATION ASSESSMENT  
**Prepared:** 2026-11-25

---

## 1. Overview

Phase 3.3 delivers real AWS telemetry integration: the backend shifts from fixture-based data to live Nagios and Puppet data sourced from the Management EC2, persisted in MySQL on the Application EC2, and displayed in the React frontend.

**Estimated total effort:** 3–5 days (single developer)  
**Dependencies:** Instructor sign-off on EC2 access and security group changes.

---

## 2. Work Packages

### WP-1 — Real `status.dat` Block Parser (Backend)
**Files:** `backend/src/adapters/monitoring/nagiosLiveAdapter.js` (new)  
**Effort:** 0.5 day  
**Description:**
- Implement regex-based block extractor for `hoststatus` and `servicestatus` blocks.
- Map all Nagios state codes to `OK/WARNING/CRITICAL/UNKNOWN`.
- Parse `performance_data` fields (rta, pl, response time).
- Auto-create incidents for non-OK states.
- Write unit tests using the existing `nagios_status_sample.dat` fixture with real block format.

**Acceptance:** Parser correctly identifies 2 hosts and 11 services from a sample block-format `.dat` file.

---

### WP-2 — Puppet YAML Report Parser (Backend)
**Files:** `backend/src/adapters/monitoring/puppetLiveAdapter.js` (new)  
**npm packages:** `yaml`  
**Effort:** 0.5 day  
**Description:**
- Install `yaml` package.
- Parse `last_run_summary.yaml` into the existing server shape.
- Map all Puppet fields to `servers` table columns (003 migration columns).
- Write unit tests using a sample YAML fixture.

**Acceptance:** Parser produces a valid server object with all Puppet telemetry columns populated.

---

### WP-3 — Telemetry Agent (Management EC2)
**Files:** `scripts/telemetry_agent.py` (new, to be deployed to EC2)  
**Effort:** 0.5 day  
**Description:**
- Minimal Python 3 HTTPS server binding to `172.31.12.154`.
- Routes: `GET /nagios/status`, `GET /puppet/summary`.
- Shared API-key authentication via `Authorization: Bearer` header.
- Self-signed TLS certificate for HTTPS.
- Systemd unit file for auto-start.

**Acceptance:** `curl -k -H "Authorization: Bearer <KEY>" https://172.31.12.154:9090/nagios/status` returns non-empty content on Management EC2.

> [!IMPORTANT] Requires EC2 access and security group update. Needs approval before execution.

---

### WP-4 — Live Adapters with VPC HTTP Calls (Backend)
**Files:** `nagiosLiveAdapter.js`, `puppetLiveAdapter.js`, `monitoringProvider.js`  
**npm packages:** `axios` (backend)  
**Effort:** 0.5 day  
**Description:**
- Replace file reads in both adapters with authenticated `axios.get()` calls to the VPC telemetry endpoint.
- Load TLS CA cert for validation (or disable strict cert check for self-signed, with warning).
- Update `monitoringProvider.js` to add `'live'` mode that uses both live adapters.
- Add `NAGIOS_TELEMETRY_URL`, `PUPPET_TELEMETRY_URL`, `TELEMETRY_API_KEY` environment variables.

**Acceptance:** With Management EC2 running, `MONITORING_MODE=live` retrieves real data and all 24 Jest tests still pass with `MONITORING_MODE=mock`.

---

### WP-5 — Sync History and Error Logging (Backend + DB)
**Files:** `database/migrations/004_phase3_3_telemetry.sql`, `monitoringSyncService.js`  
**Effort:** 0.5 day  
**Description:**
- Create migration 004 (see Database Plan).
- Update `monitoringSyncService.js` to write to `monitoring_sync_history` and catch errors to `sync_error_logs`.
- Update sync endpoint response to include `sync_id` from history table.

**Acceptance:** After a manual sync, `SELECT * FROM monitoring_sync_history LIMIT 1` returns a row with correct counts.

---

### WP-6 — Auto-Sync Scheduler (Backend)
**Files:** `backend/src/scheduler.js` (new), `backend/src/index.js`  
**npm packages:** `node-cron`  
**Effort:** 0.25 day  
**Description:**
- Implement 5-minute cron job activating only when `MONITORING_MODE=live`.
- Add `startAutoSync()` call to `index.js`.
- Scheduler logs outcome to console and `monitoring_sync_history`.

**Acceptance:** With `MONITORING_MODE=live`, the `monitoring_snapshots` table grows by 2 × (number of services) rows every 5 minutes.

---

### WP-7 — Production Database Setup (Application EC2)
**Effort:** 0.5 day (requires EC2 access)  
**Description:**
- Create `cloudops_db` and `cloudops_app` user on `172.31.39.58:3306`.
- Apply all 4 migrations.
- Verify schema via `SHOW TABLES;` and `SELECT * FROM schema_migrations;`.

> [!IMPORTANT] Requires SSH to `appserver`. Needs approval.

---

### WP-8 — Backend Deployment to `appserver`
**Effort:** 0.5 day (requires EC2 access)  
**Description:**
- Install Node.js LTS via `nvm`.
- Clone/upload repository and run `npm ci`.
- Configure `/etc/cloudops/backend.env` with production secrets.
- Create and enable systemd unit.
- Confirm health check responds.

> [!IMPORTANT] Requires SSH to `appserver`. Needs approval.

---

### WP-9 — Apache Proxy via Puppet
**Effort:** 0.5 day  
**Description:**
- Write Puppet manifest additions to `apache/init.pp`:
  - Enable `proxy`, `proxy_http`, `rewrite` modules.
  - Add VirtualHost: static files from `dist/`, proxy `/api` to `:5000`.
- Run `puppet agent -t` on `appserver`.
- Verify via `curl http://APPLICATION_PUBLIC_IP/` (or internal `http://172.31.39.58/`).

---

### WP-10 — Integration Testing and Reports
**Effort:** 0.5 day  
**Description:**
- End-to-end test: Dashboard shows LIVE badge, real server data, real service states.
- Trigger sync via UI and confirm `monitoring_sync_history` row.
- Chaos test: Stop Apache on `appserver`; confirm Nagios detects CRITICAL, incident created in DB, dashboard shows WARNING/CRITICAL.
- Update all Phase 3.3 reports with actual test evidence.
- Final Phase 3.3 acceptance report.

---

## 3. Implementation Sequence

```
flowchart LR
  WP1[WP-1\nNagios Parser] --> WP4[WP-4\nLive Adapters]
  WP2[WP-2\nPuppet YAML Parser] --> WP4
  WP3[WP-3\nTelemetry Agent\n(EC2 — needs approval)] --> WP4
  WP4 --> WP5[WP-5\nSync History & Errors]
  WP5 --> WP6[WP-6\nAuto-Sync Scheduler]
  WP7[WP-7\nProduction DB\n(EC2 — needs approval)] --> WP8[WP-8\nBackend Deployment\n(EC2 — needs approval)]
  WP6 --> WP8
  WP8 --> WP9[WP-9\nApache Proxy\nvia Puppet]
  WP9 --> WP10[WP-10\nIntegration Testing]
```

---

## 4. Work Packages That Require No EC2 Access

These can be implemented immediately in the local repository:

| WP | Description | Blocks |
|:---|:---|:---|
| WP-1 | Nagios block parser | — |
| WP-2 | Puppet YAML parser | — |
| WP-5 | Sync history migration + service updates | — |
| WP-6 | Auto-sync scheduler | — |
| Partial WP-4 | Adapter code (VPC calls can be written locally; tested with mock URL returning fixture data) | WP-3 for real EC2 test |

---

## 5. Milestones

| Milestone | WPs Complete | Gate |
|:---|:---|:---|
| M1 — Local parsers complete | WP-1, WP-2 | All 24 backend tests pass |
| M2 — Sync infrastructure complete | WP-5, WP-6 | Local sync history table populated |
| M3 — EC2 agent live | WP-3, WP-7 | Real data returned via VPC endpoint |
| M4 — Backend on EC2 | WP-4, WP-8 | Health check passes on `appserver` |
| M5 — Full stack live | WP-9, WP-10 | Dashboard shows LIVE badge; chaos test passes |

---

## 6. Items Blocked on Approval

| Item | Blocked on | Priority |
|:---|:---|:---|
| WP-3 (Telemetry agent) | EC2 SSH access + SG change approval | HIGH |
| WP-7 (Production DB) | EC2 SSH access to `appserver` | HIGH |
| WP-8 (Backend deployment) | Node.js installation approval | HIGH |
| WP-9 (Apache proxy) | Puppet manifest change approval | MEDIUM |
