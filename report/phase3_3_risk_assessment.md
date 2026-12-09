# Phase 3.3 — Risk Assessment

**Document Status:** PRE-IMPLEMENTATION ASSESSMENT  
**Prepared:** 2026-11-25

---

## 1. Risk Matrix

| ID | Risk | Probability | Impact | Severity | Mitigation |
|:---|:---|:---:|:---:|:---:|:---|
| R-01 | EC2 instances are stopped/terminated before implementation | Medium | High | **HIGH** | Confirm instance state via AWS Console before starting; use Elastic IP if public IP has changed |
| R-02 | Telemetry agent security misconfiguration exposes Nagios data publicly | Low | Critical | **HIGH** | Bind agent to private IP only; SG restricted to `172.31.39.58/32`; API key required |
| R-03 | `status.dat` block format differs from fixture (Nagios version-specific fields) | Medium | Medium | **MEDIUM** | Inspect actual `status.dat` before finalizing parser; use tolerant field parsing |
| R-04 | Puppet `last_run_summary.yaml` path differs between Puppet versions | Medium | Medium | **MEDIUM** | Support multiple paths; fall back gracefully with warning |
| R-05 | Node.js memory pressure on Application EC2 (1.9 GiB RAM) | Medium | Medium | **MEDIUM** | Measure baseline memory; limit Node heap with `--max-old-space-size`; use PM2 with memory limit |
| R-06 | Auto-sync at 5-minute intervals overloads Management EC2 Nagios | Low | Low | **LOW** | Telemetry agent reads a file, not running live checks; file read is cheap |
| R-07 | MySQL connection failures during auto-sync corrupt partial data | Low | Medium | **MEDIUM** | Use DB transactions for upsert batches; on failure, log to `sync_error_logs` and return partial summary |
| R-08 | API key exposed via log files or error messages | Low | High | **HIGH** | Never log API key; redact from error messages; store in EnvironmentFile with chmod 600 |
| R-09 | TLS certificate self-signed — backend rejects it | Medium | Low | **LOW** | Distribute CA cert to backend; configure Node to trust it; document as academic exception |
| R-10 | Puppet agent runs during deployment, reverting manual configuration | Medium | High | **HIGH** | Make all changes via Puppet manifests; never manually configure files managed by Puppet |
| R-11 | Mock adapter broken by live adapter code changes | Low | High | **HIGH** | `monitoringProvider.js` mode selector is isolated; run full test suite with `MONITORING_MODE=mock` before deploy |
| R-12 | Production MySQL `cloudops_db` schema migration fails mid-way | Low | High | **HIGH** | Run migrations in a transaction; test all 4 migrations on local Docker first |
| R-13 | Frontend receiving real CRITICAL incidents causes UI confusion | Low | Low | **LOW** | Frontend already handles CRITICAL badges and incident list; tested in mock mode |
| R-14 | EC2 public IP changes after stop/start | Medium | Medium | **MEDIUM** | Use private IPs for all internal communication; update CORS/frontend API URL only if public IP changes |
| R-15 | Auto-sync fills `monitoring_snapshots` table rapidly | Low | Medium | **MEDIUM** | Implement retention purge job (see Database Plan §7); monitor disk usage |

---

## 2. High-Severity Risks — Detailed Analysis

### R-01 — EC2 Instance Availability
**Scenario:** EC2 instances were stopped to save costs between sessions.  
**Detection:** AWS Console shows instance state; `curl` to public IP fails.  
**Mitigation:** Start instances before beginning WP-3 or later; note that public IPs change on start/stop unless Elastic IPs are assigned.  
**Contingency:** If instances cannot be started, all WPs that do not require EC2 (WP-1, WP-2, WP-5, WP-6) can still proceed.

### R-02 — Telemetry Agent Security Misconfiguration
**Scenario:** Agent inadvertently bound to `0.0.0.0` or port opened publicly in SG.  
**Impact:** Any internet host can query Nagios host states and service details — information disclosure.  
**Mitigation:**
1. Explicitly bind agent to `172.31.12.154` in code.
2. SG rule source set to exactly `172.31.39.58/32`.
3. Verify after SG change: `curl https://<PUBLIC_IP>:9090/nagios/status` from local machine must time out or be refused.

### R-08 — API Key Exposure
**Scenario:** `TELEMETRY_API_KEY` appears in application logs, stack traces, or error responses.  
**Mitigation:**
- Never pass API key as a URL query parameter.
- Error handler must not echo request headers.
- `EnvironmentFile` has `chmod 600`; readable only by service user.
- Git `pre-commit` hook to scan for key pattern (optional).

### R-11 — Mock Adapter Regression
**Scenario:** Changes to `monitoringProvider.js` or the shared persistence service break mock mode.  
**Gate:** Full Jest suite (24 tests) must pass with `MONITORING_MODE=mock` before any EC2 deployment.

---

## 3. Operational Risks

### Auto-Sync Failure Cascade
If the telemetry agent is unreachable, the auto-sync cron will log an error every 5 minutes.  
**Mitigation:** Implement exponential back-off in the scheduler after 3 consecutive failures; alert via `sync_error_logs`.

### Puppet Conflict with Manual Files
If the backend `.env` or Apache VirtualHost is managed by Puppet, any manual edit will be reverted on the next catalog run.  
**Mitigation:** All production configuration must be managed via Puppet manifests; manual edits must not be made to Puppet-managed files.

---

## 4. Data Quality Risks

| Risk | Description | Mitigation |
|:---|:---|:---|
| Stale `status.dat` | Nagios last write may be old if check interval is long | Display `last_check` timestamp in UI alongside state |
| Puppet summary from last run | May be hours old if agent runs infrequently | Display `puppet_last_run_at` with age warning if > 2 hours |
| Hostname mismatch | Nagios `host_name` vs. database `hostname` casing difference | Normalize to lowercase before upsert |
| Duplicate incidents | State check: same service flaps between OK and CRITICAL | Only create incident on initial transition; resolve automatically on OK |

---

## 5. Rollback Triggers

The following conditions should immediately trigger a rollback:

| Condition | Rollback Action |
|:---|:---|
| Health check endpoint returns non-200 after deployment | Revert to previous backend version; restart service |
| Telemetry agent causes any publicly accessible port on Management EC2 | Stop agent; revert SG rule immediately |
| `monitoring_sync_history` shows >3 consecutive FAILED status | Switch to `MONITORING_MODE=mock`; investigate |
| MySQL disk usage exceeds 80% on `appserver` | Pause auto-sync; run retention purge |
| Any EC2 service (Nagios, Puppet, Apache, MySQL) stops responding | Investigate before continuing; do not restart services without understanding root cause |

---

## 6. Risk Summary

| Severity | Count | WPs Affected |
|:---|:---|:---|
| HIGH | 4 | R-01, R-02, R-08, R-11 |
| MEDIUM | 6 | R-03, R-04, R-05, R-07, R-10, R-12, R-14 |
| LOW | 5 | R-06, R-09, R-13, R-15 |

> [!WARNING] The four HIGH-severity risks (EC2 availability, telemetry security, API key exposure, mock regression) must each have documented mitigations confirmed as applied before Phase 3.3 is considered ready for implementation.
