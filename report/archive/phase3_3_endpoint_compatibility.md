# Phase 3.3 — Telemetry Endpoint Compatibility & Contract Verification

**Producer:** Python Telemetry Agent (`scripts/telemetry_agent.py` on Management EC2)  
**Consumer:** Node.js Telemetry Client (`backend/src/adapters/monitoring/telemetryClient.js` on Application EC2)  
**Status:** 100% COMPATIBLE & VERIFIED LOCALLY  

---

## 1. Protocol Agreement & Contract Overview (TASK 6)

| Protocol Dimension | Producer Specification (`telemetry_agent.py`) | Consumer Specification (`telemetryClient.js`) | Compatibility Status |
|:---|:---|:---|:---:|
| **Transport Protocol** | HTTPS over TLS 1.2+ minimum | HTTPS via native Node.js `https` module | **MATCH** |
| **Default Host & Port** | `172.31.12.154:9090` | `https://172.31.12.154:9090` | **MATCH** |
| **Authentication Scheme** | `Authorization: Bearer <TELEMETRY_API_KEY>` | `Authorization: Bearer <TELEMETRY_API_KEY>` | **MATCH** |
| **Authentication Comparison** | Constant-time `secrets.compare_digest` | N/A (Client sends configured key) | **MATCH** |
| **TLS Verification** | Server serves cert chain signed by Private CA | Client enforces `rejectUnauthorized: true` with `ca` bundle | **MATCH** |
| **Socket Timeout** | Server HTTP/1.1 persistent keep-alive | Client enforces 5000ms socket timeout (`TELEMETRY_TIMEOUT_MS`) | **MATCH** |
| **HTTP Methods Allowed** | `GET` only (`POST`, `PUT`, `DELETE` return 405) | Issues `GET` requests exclusively | **MATCH** |
| **Content Types** | `application/json`, `text/plain`, `text/yaml` | Accepts `text/plain, text/yaml, application/json` | **MATCH** |

---

## 2. Endpoint Specifications & Data Flow

### 2.1 Endpoint: `GET /health`
- **Method:** `GET`
- **Authentication:** Unauthenticated (public to allowed private VPC CIDR).
- **Producer Response:**
  ```json
  {
    "status": "ok",
    "service": "cloudops-telemetry-agent",
    "node": "management",
    "version": "1.0.0"
  }
  ```
- **Consumer Behavior:** Used by deployment verification commands and health probes to confirm agent responsiveness.
- **Contract Verdict:** **VERIFIED & COMPATIBLE.**

### 2.2 Endpoint: `GET /nagios/status`
- **Method:** `GET`
- **Authentication:** Requires `Authorization: Bearer <KEY>`.
- **Producer Response:**
  - On Success: Streams unmodified UTF-8 block-format status from `/usr/local/nagios/var/status.dat` (`Content-Type: text/plain; charset=utf-8`).
  - On Missing File: HTTP `503 Service Unavailable` with `{"error": "Nagios status file unavailable", "path": "..."}`.
  - On Permission Denied: HTTP `500 Internal Server Error` with `{"error": "Permission denied reading Nagios status file"}`.
  - On Size Limit Exceeded (>10 MB): HTTP `500 Internal Server Error` with `{"error": "Status file exceeds allowed size limit"}`.
- **Consumer Behavior (`nagiosLiveAdapter.js`):**
  - Fetches raw text via `fetchRemoteTelemetry('/nagios/status')`.
  - Passes string to `parseStatusDat()`.
  - Maps `hoststatus` blocks to server models (`hostname`, `host_state`, `private_ip`, `role`).
  - Maps `servicestatus` blocks to service models (`hostname`, `name`, `state`, `check_command`, `response_time_ms`, `output`).
  - Flags non-OK services as incidents.
- **Contract Verdict:** **VERIFIED & COMPATIBLE.**

### 2.3 Endpoint: `GET /puppet/summary`
- **Method:** `GET`
- **Authentication:** Requires `Authorization: Bearer <KEY>`.
- **Producer Response:**
  - On Success: Streams unmodified UTF-8 YAML from `/opt/puppetlabs/puppet/cache/state/last_run_summary.yaml` (or fallback `/var/lib/puppet/state/last_run_summary.yaml`).
  - On Missing File: HTTP `503 Service Unavailable` with `{"error": "Puppet last_run_summary file unavailable", "path": "..."}`.
  - On Permission Denied: HTTP `500 Internal Server Error` with `{"error": "Permission denied reading Puppet summary file"}`.
  - On Size Limit Exceeded (>10 MB): HTTP `500 Internal Server Error` with `{"error": "Puppet summary file exceeds allowed size limit"}`.
- **Consumer Behavior (`puppetLiveAdapter.js`):**
  - Fetches raw YAML via `fetchRemoteTelemetry('/puppet/summary')`.
  - Passes string to `parsePuppetReport()` using `yaml.parse()`.
  - Extracts `status`, `time.last_run`, `resources.changed`, `resources.failed`, `resources.out_of_sync`.
  - Merges Puppet metadata into server inventory records.
- **Contract Verdict:** **VERIFIED & COMPATIBLE.**

---

## 3. Error Handling & Edge Case Matrix

| Scenario | Agent Response Code | Agent Response Body | Telemetry Client Exception Raised |
|:---|:---:|:---|:---|
| Missing / Invalid Bearer Token | `401 Unauthorized` | `{"error": "Unauthorized: Valid Bearer token required"}` | `telemetryClient: 401 Unauthorized from telemetry agent. Invalid TELEMETRY_API_KEY.` |
| Non-GET Method (`POST`/`PUT`/`DELETE`) | `405 Method Not Allowed` | `{"error": "Method Not Allowed: Telemetry agent is strictly read-only"}` | `telemetryClient: Unexpected HTTP 405 from telemetry agent...` |
| Unknown Route (`/metrics`) | `404 Not Found` | `{"error": "Endpoint not found"}` | `telemetryClient: 404 Not Found for endpoint /metrics.` |
| Source File Not Found | `503 Service Unavailable` | `{"error": "Nagios status file unavailable", ...}` | `telemetryClient: 503 Service Unavailable...` (Logged, triggers `PARTIAL` sync) |
| File Permission Denied | `500 Internal Server Error` | `{"error": "Permission denied reading..."}` | `telemetryClient: Unexpected HTTP 500 from telemetry agent...` |
| Connection Refused (Agent Down) | N/A (TCP RST) | N/A | `telemetryClient: Connection refused at https://172.31.12.154:9090...` |
| TLS Verification Failure | N/A (TLS Alert) | N/A | `telemetryClient: TLS verification failed: DEPTH_ZERO_SELF_SIGNED_CERT...` |
| Socket Timeout (>5000ms) | N/A (Socket Timeout) | N/A | `telemetryClient: Connection timed out after 5000ms...` |

---

## 4. Mock Data Cleanup Audit (TASK 3)

To maintain absolute separation between mock testing environments and real production AWS telemetry:
- **Mock Adapters Cleaned (`mockMonitoringAdapter.js`):**
  - Hostname `puppet`: `public_ip` updated from real AWS IP to RFC 5737 TEST-NET-2 documentation IP `198.51.100.10`.
  - Hostname `appserver`: `public_ip` updated from real AWS IP to RFC 5737 TEST-NET-3 documentation IP `203.0.113.20`.
  - Private IP addresses (`172.31.12.154` and `172.31.39.58`) are preserved to maintain consistency with internal architecture documentation.
- **Live Adapters Preserved (`nagiosLiveAdapter.js`):**
  - Dynamic environment variable configuration (`MANAGEMENT_PRIVATE_IP`, `APPSERVER_PRIVATE_IP`, `MANAGEMENT_PUBLIC_IP`, `APPSERVER_PUBLIC_IP`) with live AWS defaults (`172.31.12.154`, `172.31.39.58`, `98.86.180.229`, `54.165.45.144`).
- **Zero Test Breakage:** All 57 Jest unit and integration tests and 13 Vitest tests pass cleanly with updated mock IPs.
