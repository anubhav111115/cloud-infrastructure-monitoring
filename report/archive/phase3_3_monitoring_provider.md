# Phase 3.3 — Monitoring Provider Documentation

**Module:** `backend/src/adapters/monitoring/monitoringProvider.js`  
**Test Suite:** `backend/tests/monitoringProvider.test.js` (6 tests passing)  
**Status:** IMPLEMENTED & VERIFIED LOCALLY  

---

## 1. Overview & Architecture

`monitoringProvider.js` serves as the centralized telemetry dispatcher for CloudOps Control Center. It maps runtime configuration (`MONITORING_MODE`) to the appropriate monitoring adapter, produces honest source metadata, and strictly enforces the **no silent fallback** rule.

---

## 2. Supported Monitoring Modes

| `MONITORING_MODE` | Adapter Assigned | Source Metadata | Purpose |
|:---|:---|:---|:---|
| `mock` (default) | `mockMonitoringAdapter.js` | `mock_adapter` | Static, reproducible tests and zero-dependency local dev |
| `nagios` | `nagiosAdapter.js` | `nagios_adapter` | Legacy semicolon fixture parsing (Phase 3.1 backward compatibility) |
| `puppet` | `puppetAdapter.js` | `puppet_adapter` | Legacy JSON fixture parsing (Phase 3.1 backward compatibility) |
| `live` | Combined `nagiosLiveAdapter` + `puppetLiveAdapter` | `live_fixture` (or `live_remote`) | Unified real telemetry: Nagios hosts + Puppet drift & resource state |
| `nagios_live` | `nagiosLiveAdapter.js` | `nagios_live_fixture` | Independent Nagios block fixture parsing |
| `puppet_live` | `puppetLiveAdapter.js` | `puppet_live_fixture` | Independent Puppet YAML fixture parsing |

---

## 3. Combined Live Telemetry Architecture

When `MONITORING_MODE=live` is selected:
1. **Servers (`getServers()`):**
   - Fetches host records from `nagiosLiveAdapter`.
   - Fetches configuration report from `puppetLiveAdapter`.
   - Merges Puppet fields (`puppet_managed`, `puppet_last_run_at`, `puppet_run_status`, `puppet_changed_resources`, `puppet_failed_resources`, `puppet_drift_detected`, `puppet_report_summary`) onto matching hostnames (`appserver`).
2. **Services (`getServices()`):** Sourced from `nagiosLiveAdapter`.
3. **Incidents (`getIncidents()`):** Merges service incidents from Nagios with catalog failure incidents from Puppet.
4. **Snapshots (`getSnapshots()`):** Sourced from Nagios time-series telemetry.

---

## 4. No Silent Fallback Guarantee

If an invalid `MONITORING_MODE` is specified (e.g. `unsupported_mode`), or if a fixture file is missing, `monitoringProvider.js` **never** falls back to mock data. Instead, it throws an explicit error:
```
Error: Unsupported MONITORING_MODE "unsupported_mode". Supported: mock, nagios, puppet, live, nagios_live, puppet_live.
```
This guarantees that operators and automated test runners immediately detect misconfigurations rather than falsely believing live telemetry is working.

---

## 5. Source Metadata Transparency

`getMonitoringSource()` dynamically evaluates `MONITORING_MODE` and the underlying adapter data sources (`NAGIOS_DATA_SOURCE`, `PUPPET_DATA_SOURCE`).
- **Fixture-based telemetry:** Appends `_fixture` (e.g. `live_fixture`, `nagios_live_fixture`).
- **Remote telemetry (future):** Appends `_remote` or `_ec2` (e.g. `live_remote`).
- **Mock data:** Returns `mock_adapter`.

The frontend badge uses this string to accurately render `MOCK` vs. `LIVE` without misleading operators.

---

## 6. Test Evidence

From `backend/tests/monitoringProvider.test.js`:
- ✅ `MOCK mode returns mock adapter data with source mock_adapter`
- ✅ `LIVE mode returns combined live fixture data with source live_fixture`
- ✅ `NAGIOS_LIVE mode returns Nagios live data with source nagios_live_fixture`
- ✅ `PUPPET_LIVE mode returns Puppet live data with source puppet_live_fixture`
- ✅ `Invalid MONITORING_MODE throws meaningful error and never silently falls back to mock`
- ✅ `Missing fixture throws clear error and does not silently fall back`
