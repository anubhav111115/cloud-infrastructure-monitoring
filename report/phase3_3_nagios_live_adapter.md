# Phase 3.3 — Nagios Live Adapter Documentation

**Module:** `backend/src/adapters/monitoring/nagiosLiveAdapter.js`  
**Test Suite:** `backend/tests/nagiosLive.test.js` (8 tests passing)  
**Status:** IMPLEMENTED & VERIFIED LOCALLY  

---

## 1. Overview & Architecture

The `nagiosLiveAdapter` replaces the legacy semicolon-delimited fixture parser with a parser for actual Nagios Core `status.dat` block structures. It parses both `hoststatus` and `servicestatus` blocks, normalises states, parses timestamps, extracts plugin output and performance data, and auto-detects incidents from non-OK hard states.

### Dual-Mode Support
1. **Local Fixture Mode (`NAGIOS_DATA_SOURCE=fixture`, default):**
   - Reads realistic block-format fixtures from `tests/fixtures/monitoring/nagios_status_block.dat`.
   - Supports custom fixture paths via `NAGIOS_FIXTURE_FILE`.
   - Completely local, offline, and deterministic for CI/CD and local development.
2. **Future Remote Telemetry Mode (`NAGIOS_DATA_SOURCE=remote`):**
   - Designed to fetch from `NAGIOS_TELEMETRY_URL` via the private VPC telemetry agent.
   - Throws a clean, descriptive error during the local phase:
     `"nagiosLiveAdapter: NAGIOS_DATA_SOURCE=remote is not yet active. The VPC telemetry agent has not been deployed on the Management EC2. Set NAGIOS_DATA_SOURCE=fixture for local development."`
   - **Never silently falls back to mock data.**

---

## 2. Block Parsing Implementation

Nagios `status.dat` stores object state in bracketed blocks:
```
hoststatus {
    host_name=appserver
    current_state=0
    plugin_output=PING OK - Packet loss = 0%, RTA = 0.74 ms
    performance_data=rta=0.744ms;3000.000;5000.000;0; pl=0%;80;100;;
    last_check=1748167200
    state_type=1
}
servicestatus {
    host_name=puppet
    service_description=Swap Usage
    current_state=2
    plugin_output=SWAP CRITICAL: 0% free - total: 0 MB
    performance_data=swap=0MB;0;0;0;0
    last_check=1748167000
    current_attempt=3
    max_attempts=3
    state_type=1
}
```

### Parser Specification (`parseStatusDat`)
- Regex-based block extractor: `/(\w+)\s*\{([^}]*)\}/gs`.
- Extracts key-value lines (`key=val`) while tolerating empty lines, comments, and missing values.
- Ignores non-monitoring blocks (`info`, `programstatus`, `contactstatus`) safely without errors.
- Validates that at least one block was found; throws if file is empty or malformed.

---

## 3. State & Field Normalisation

### Host State Normalisation
| Nagios `current_state` | Normalised `host_state` |
|:---:|:---:|
| `0` | `UP` |
| `1` | `DOWN` |
| `2` | `UNREACHABLE` |
| `3` / other | `UNKNOWN` |

### Service State Normalisation
| Nagios `current_state` | Normalised `state` | Auto-Incident Severity |
|:---:|:---:|:---:|
| `0` | `OK` | N/A (no incident) |
| `1` | `WARNING` | `MEDIUM` |
| `2` | `CRITICAL` | `CRITICAL` |
| `3` / other | `UNKNOWN` | `LOW` |

### Timestamp & Metric Normalisation
- `last_check`: Unix epoch integer converted to ISO-8601 UTC string (`2025-05-25T10:00:00.000Z`).
- `response_time_ms`: `check_execution_time` (seconds) multiplied by 1000 and rounded to integer milliseconds.
- `state_type`: `1` -> `HARD`, `0` -> `SOFT`.
- `is_flapping`: Boolean from `attrs.is_flapping === '1'`.
- `perfdata`: Preserved verbatim for chart metric parsing.

---

## 4. Exported Interface

```javascript
export function getServers(): Array<Server>;
export function getServices(): Array<Service>;
export function getIncidents(): Array<Incident>;
export function getSnapshots(): Array<Snapshot>;
export function parseStatusDat(raw: string): { hosts: Array, services: Array };
export function normaliseHostState(code: string|number): string;
export function normaliseSvcState(code: string|number): string;
export function parseEpoch(raw: string): string|null;
```

---

## 5. Test Evidence

From `backend/tests/nagiosLive.test.js`:
- ✅ `normaliseHostState maps state codes correctly`
- ✅ `normaliseSvcState maps service status codes correctly`
- ✅ `parseEpoch parses unix epoch into ISO timestamp`
- ✅ `parseStatusDat extracts multiple hosts and services accurately`
- ✅ `buildMonitoringData creates normalised servers, services, and auto-created incidents`
- ✅ `parseStatusDat throws on empty, null, or malformed status.dat`
- ✅ `getServers, getServices, getIncidents, getSnapshots work with realistic fixture file`
- ✅ `remote mode throws clear error in local environment`
