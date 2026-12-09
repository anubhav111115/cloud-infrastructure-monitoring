# Phase 3 — Implementation Plan (Pre-Implementation Blueprint)

**Policy:** Inspection and planning only. All Phase 2.3 functionality remains intact behind `MONITORING_MODE=mock`. Live AWS/Nagios/Puppet integration (`MONITORING_MODE=live`) will execute only after explicit user approval.

---

## 1. Proposed Target Architecture

```text
[ Browser ] --HTTP/80--> [ Apache2 on appserver (172.31.39.58) ]
                            |-- /          -> /var/www/cloudops/dist (React SPA)
                            '-- /api/*     -> http://127.0.0.1:5000 (Express Backend)
                                                 |-- MySQL 8.0 (172.31.39.58:3306 / cloudops_db)
                                                 '-- VPC Poll (172.31.12.154) -> Nagios / Puppet Agent Feed
```

## 2. Nagios & Puppet Integration Methods (VPC Internal Only)

- **Nagios (`MONITORING_MODE=live`):** Deploy a minimal, read-only, token-authenticated internal status exporter (or Nagios CGI/JSON `statusjson.cgi` endpoint) on Management EC2 (`172.31.12.154`, restricted via Security Group to `172.31.39.58`) exposing parsed `/usr/local/nagios/var/status.dat` host/service JSON, plus a restricted `force-check` command wrapper writing to `/usr/local/nagios/var/rw/nagios.cmd`.
- **Puppet:** Expose agent last-run summary (`/opt/puppetlabs/puppet/cache/state/last_run_summary.yaml`) or Puppet Server report summary over the same VPC-restricted internal feed so CloudOps displays catalog status, drift count, and last run timestamp without exposing Puppet CA ports (`8140`) externally.

## 3. Ordered Implementation Steps

1. **Step 1 — Database & Config Preparation (Local + EC2 MySQL):**
   - Add `MONITORING_MODE=mock|live` and `NAGIOS_FEED_URL` / `NAGIOS_FEED_TOKEN` to `backend/.env.example`.
   - Create additive migration `003_live_monitoring.sql` adding `puppet_status`, `puppet_last_run_at`, and `perfdata` columns.
2. **Step 2 — Backend Adapter Abstraction (`backend/src/services/`):**
   - Implement `nagiosAdapter.js` (parses Nagios JSON/`status.dat` format, syncs `servers`, `monitored_services`, `monitoring_snapshots`, and creates/updates `incidents` in MySQL).
   - Implement `monitoringProvider.js` factory selecting `mockMonitoringAdapter` vs `nagiosAdapter` based on `MONITORING_MODE`.
   - Update `servers.js`, `services.js`, `incidents.js`, and `metrics.js` to read/write MySQL when in `live` mode, with `infrastructure:remediate` endpoint for Puppet run status.
3. **Step 3 — Frontend Enhancements (`frontend/src/pages/`):**
   - Display `source` badge (`Live Nagios` vs `Mock Monitoring Mode`) in `AppLayout.jsx`.
   - Add Puppet status/last-run columns to `Servers.jsx`, perfdata metrics to `Services.jsx`, Acknowledge/Resolve workflow to `Incidents.jsx`, and time-range selector (`1h`, `6h`, `24h`) to `Dashboard.jsx`.
4. **Step 4 — Production Server Provisioning (Requires Explicit Approval):**
   - Provision `cloudops_db` + least-privilege `cloudops_app` user on `appserver` MySQL (`172.31.39.58:3306`) and run migrations `001`, `002`, `003`.
   - Install Node.js 20+ LTS on `appserver`, deploy backend under `systemd` (`cloudops-backend.service`), build React `dist/` to `/var/www/cloudops/dist`.
   - Configure Puppet `apache` module for `cloudops.conf` VirtualHost (`FallbackResource /index.html`, `ProxyPass /api http://127.0.0.1:5000/api`) and verify `puppet agent -t` idempotency.

## 4. Security, Testing & Rollback Strategy

- **Security:** Internal Nagios/Puppet feed bound strictly to VPC private IP (`172.31.12.154`), authenticated via shared HMAC/Bearer token, accessible only from `172.31.39.58` via AWS Security Group. Production backend runs with `NODE_ENV=production`, `HttpOnly` `Secure` cookies (HTTPS termination recommended), and rotated secrets.
- **Testing Strategy:** Unit test `nagiosParser` with sample `status.dat` fixtures locally before touching EC2; run full Jest + Vitest + Playwright regression suite with `MONITORING_MODE=mock`, then smoke-test `MONITORING_MODE=live` post-deployment.
- **Rollback Strategy:** Keep existing `/var/www/html/index.html` backup; switch `MONITORING_MODE=mock` to isolate Nagios feed issues; revert Puppet `apache` manifest and `systemctl stop cloudops-backend` to restore pre-Phase 3 state cleanly.

## 5. Risks & Dependencies

- **RAM Headroom on `appserver`:** `cloudops_implementation_plan.md` notes ~1,037 MB free RAM on `appserver`; running `npm run build` locally (rather than on EC2) avoids Vite build OOM spikes on `appserver`.
- **HTTPS Cookie Flag:** Setting `NODE_ENV=production` enables `cookie.secure = true`, which requires TLS/HTTPS or explicit `COOKIE_SECURE=false` override if Apache serves plain HTTP port 80 during academic demo.
- **Prerequisites Before Execution:** Explicit user approval to access AWS/EC2, provision `appserver` MySQL & Node.js, and update Puppet/Nagios internal read-only feed.
