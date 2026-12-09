# Phase 3.3 — Telemetry Architecture Design

**Document Status:** PRE-IMPLEMENTATION ASSESSMENT  
**Prepared:** 2026-11-25

---

## 1. End-to-End Data Flow

```
┌────────────────────────────────────────────────────────────────┐
│  AWS VPC  172.31.0.0/16                                        │
│                                                                │
│  Management EC2  (172.31.12.154)                               │
│  ┌─────────────────────────────────┐                           │
│  │  Nagios Core 4.5.9              │                           │
│  │  /usr/local/nagios/var/status.dat│                          │
│  │                                 │                           │
│  │  Puppet Server 9.0.24.1         │                           │
│  │  /opt/puppetlabs/puppet/cache/  │                           │
│  │    state/last_run_summary.yaml  │                           │
│  │                                 │                           │
│  │  ┌──────────────────────────┐   │                           │
│  │  │  Telemetry Agent (new)   │   │                           │
│  │  │  Node.js / Python        │   │                           │
│  │  │  HTTPS :9090 (private)   │   │                           │
│  │  │  GET /nagios/status      │   │                           │
│  │  │  GET /puppet/summary     │   │                           │
│  │  └────────────┬─────────────┘   │                           │
│  └───────────────│─────────────────┘                           │
│                  │ HTTPS (VPC private, port 9090)              │
│                  │ Authorization: Bearer <TELEMETRY_API_KEY>   │
│  Application EC2 (172.31.39.58)    │                           │
│  ┌───────────────▼─────────────────┐                           │
│  │  CloudOps Backend (Express)     │                           │
│  │  MONITORING_MODE=live           │                           │
│  │                                 │                           │
│  │  NagiosLiveAdapter              │                           │
│  │    fetch(NAGIOS_TELEMETRY_URL)  │                           │
│  │    parseStatusDat(raw)          │                           │
│  │                                 │                           │
│  │  PuppetLiveAdapter              │                           │
│  │    fetch(PUPPET_TELEMETRY_URL)  │                           │
│  │    parseYaml(raw)               │                           │
│  │                                 │                           │
│  │  MonitoringProvider (live)      │                           │
│  │  → monitoringSyncService        │                           │
│  │  → monitoringPersistenceService │                           │
│  │  → MySQL cloudops_db            │                           │
│  └─────────────────────────────────┘                           │
│                                                                │
└────────────────────────────────────────────────────────────────┘
                              │
                    HTTP + JWT (internet)
                              │
                    ┌─────────▼─────────┐
                    │  React Frontend   │
                    │  Dashboard        │
                    │  Servers page     │
                    │  Services page    │
                    │  Incidents page   │
                    │  Metrics charts   │
                    └───────────────────┘
```

---

## 2. Telemetry Agent Design (New Component)

### 2.1 Purpose
A minimal HTTP server on the Management EC2 that exposes two read-only authenticated endpoints, allowing the backend to retrieve Nagios and Puppet state without SSH access.

### 2.2 Implementation Options

| Option | Language | Complexity | Notes |
|:---|:---|:---|:---|
| Node.js (Express) | JavaScript | Low | Consistent with backend stack; requires Node.js on Management EC2 |
| Python (Flask/http.server) | Python | Low | Python 3 is pre-installed on Ubuntu 24.04 — no dependency installation needed |
| Nginx + CGI script | Shell | Medium | No new runtime needed; more complex config |

**Recommendation:** Python Flask or stdlib `http.server` — Python 3 is already present on Ubuntu 24.04; no additional installation needed. Node.js requires a separate install step.

### 2.3 Endpoint Specification

```
GET /nagios/status
  Authorization: Bearer <TELEMETRY_API_KEY>
  Response 200: Content-Type: text/plain
                Body: raw content of /usr/local/nagios/var/status.dat
  Response 401: { "error": "Unauthorized" }
  Response 403: { "error": "Forbidden" }

GET /puppet/summary
  Authorization: Bearer <TELEMETRY_API_KEY>
  Response 200: Content-Type: text/plain
                Body: raw content of /opt/puppetlabs/puppet/cache/state/last_run_summary.yaml
                      (or /var/lib/puppet/state/last_run_summary.yaml depending on installation)
  Response 401: { "error": "Unauthorized" }
  Response 404: { "error": "File not found" }
```

### 2.4 Telemetry Agent Systemd Unit (Proposal)
```ini
[Unit]
Description=CloudOps Telemetry Agent
After=network.target nagios.service

[Service]
Type=simple
User=nagios
EnvironmentFile=/etc/cloudops/telemetry.env
ExecStart=/usr/bin/python3 /opt/cloudops/telemetry_agent.py
Restart=on-failure
RestartSec=5

[Install]
WantedBy=multi-user.target
```

---

## 3. Nagios Data Retrieval — Full Parser Design

### 3.1 Real `status.dat` Format (Block-Based)
```
hoststatus {
    host_name=appserver
    current_state=0
    last_check=1748000000
    plugin_output=PING OK - Packet loss = 0%, RTA = 0.74 ms
    performance_data=rta=0.744ms;3000.000;5000.000;0; pl=0%;80;100;;
    last_hard_state=0
    state_type=1
    ...
}
servicestatus {
    host_name=appserver
    service_description=HTTP Web Server
    current_state=0
    last_check=1748000000
    plugin_output=HTTP OK: HTTP/1.1 200 OK - 1234 bytes in 0.045 second response time
    performance_data=time=0.045s;;;0.000000 size=1234B;;;0
    state_type=1
    ...
}
```

### 3.2 Proposed Block Parser (`nagiosLiveAdapter.js`)
```js
// Pseudocode — not yet implemented
function parseStatusDat(raw) {
  const blocks = [];
  const blockRegex = /(\w+)\s*\{([^}]*)\}/gs;
  for (const match of raw.matchAll(blockRegex)) {
    const type = match[1];       // 'hoststatus', 'servicestatus', etc.
    const body = match[2];
    const attrs = {};
    for (const line of body.split('\n')) {
      const eq = line.indexOf('=');
      if (eq > 0) attrs[line.slice(0, eq).trim()] = line.slice(eq + 1).trim();
    }
    blocks.push({ type, attrs });
  }
  return blocks;
}

const STATE_MAP = { '0': 'OK', '1': 'WARNING', '2': 'CRITICAL', '3': 'UNKNOWN' };

function normalize(blocks) {
  const servers = [], services = [], incidents = [], snapshots = [];
  for (const block of blocks) {
    if (block.type === 'hoststatus') { /* map to server shape */ }
    if (block.type === 'servicestatus') { /* map to service shape */ }
  }
  return { servers, services, incidents, snapshots };
}
```

### 3.3 State Normalization

| Nagios `current_state` | Normalized State | Host context |
|:---|:---|:---|
| `0` | `OK` / `UP` | Host: UP |
| `1` | `WARNING` | Host: N/A (host states: UP/DOWN/UNREACHABLE) |
| `2` | `CRITICAL` / `DOWN` | Host: DOWN |
| `3` | `UNKNOWN` | Host: UNREACHABLE |

---

## 4. Puppet Data Retrieval — YAML Parser Design

### 4.1 `last_run_summary.yaml` Format
```yaml
version:
  config: 1748000000
  puppet: "9.0.24.1"
resources:
  changed: 0
  failed: 0
  failed_to_restart: 0
  out_of_sync: 0
  restarted: 0
  scheduled: 0
  skipped: 0
  total: 15
time:
  last_run: 1748000000
status: unchanged
```

### 4.2 Field Mapping → Database Columns

| YAML Field | Database Column | Table |
|:---|:---|:---|
| `time.last_run` (Unix timestamp) | `puppet_last_run_at` | `servers` |
| `status` | `puppet_run_status` | `servers` |
| `resources.changed` | `puppet_changed_resources` | `servers` |
| `resources.failed` | `puppet_failed_resources` | `servers` |
| `resources.out_of_sync > 0` | `puppet_drift_detected` | `servers` |
| Entire YAML as JSON string | `puppet_report_summary` | `servers` |
| Sync timestamp | `telemetry_updated_at` | `servers` |

---

## 5. Synchronization Flow

```
POST /api/v1/monitoringSync
  (manual) OR node-cron every 5 min (auto, MONITORING_MODE=live)
        │
        ▼
  monitoringSyncService.syncMonitoringData()
        │
        ├── NagiosLiveAdapter.getServers()   ─┐
        ├── NagiosLiveAdapter.getServices()   │ → fetch(NAGIOS_TELEMETRY_URL)
        ├── NagiosLiveAdapter.getIncidents()  │   → parseStatusDat()
        └── NagiosLiveAdapter.getSnapshots() ─┘
        │
        ├── PuppetLiveAdapter.getServers() ──────── fetch(PUPPET_TELEMETRY_URL)
        │                                            → parseYaml()
        │
        ├── upsertServers()   → ON DUPLICATE KEY UPDATE
        ├── upsertServices()  → ON DUPLICATE KEY UPDATE
        ├── upsertIncidents() → auto-create if state == WARNING/CRITICAL
        └── upsertSnapshots() → append (not upsert) for history
        │
        ▼
  Return summary: { serversInserted, servicesInserted, ... }
        │
        ▼
  Frontend: source badge shows 'nagios_live' or 'puppet_live'
```

---

## 6. Failure Handling

| Failure Scenario | Handling Strategy |
|:---|:---|
| Telemetry agent unreachable (connection refused) | Catch error, log to `sync_error_logs`, return partial sync summary |
| API key rejected (401) | Log authentication failure, alert via `activity_logs`, do not crash |
| Malformed `status.dat` / YAML | Catch parse error, log, skip affected records, continue with valid data |
| MySQL write failure | Rollback upsert batch, log error, return error summary to caller |
| Sync already in progress | `isSyncing` flag already prevents concurrent syncs (existing implementation) |
| Telemetry agent file not found on EC2 | Agent returns 404; adapter logs warning and returns empty arrays |

---

## 7. Frontend Source Indicators

The existing `MonitoringSourceIndicator` component already handles arbitrary `source` strings. The backend needs only return the correct value:

| Backend `source` value | Frontend badge | Colour |
|:---|:---|:---|
| `mock_adapter` | MOCK | Grey |
| `nagios_adapter` (fixture) | MOCK | Grey |
| `puppet_adapter` (fixture) | MOCK | Grey |
| `nagios_live` | LIVE | Green |
| `puppet_live` | LIVE | Green |
| `(unknown)` | UNKNOWN | Yellow |

No frontend changes are required for source indicators — only the backend `source` string in the API response needs updating.

---

## 8. Auto-Sync Scheduler Design

```js
// backend/src/scheduler.js (new file — proposal)
import cron from 'node-cron';
import { syncMonitoringData } from './services/monitoring/monitoringSyncService.js';

export function startAutoSync() {
  if (process.env.MONITORING_MODE !== 'live') return;
  cron.schedule('*/5 * * * *', async () => {
    try {
      const summary = await syncMonitoringData();
      console.log('[AutoSync] Completed:', summary);
    } catch (err) {
      console.error('[AutoSync] Failed:', err.message);
      // Insert into sync_error_logs
    }
  });
  console.log('[AutoSync] Scheduler started — every 5 minutes');
}
```
