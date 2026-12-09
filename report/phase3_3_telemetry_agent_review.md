# Phase 3.3 — Telemetry Agent Code Review & Implementation Audit

**Module:** `scripts/telemetry_agent.py`  
**Host:** Management EC2 (`172.31.12.154`)  
**Status:** CREATED, HARDENED & AUDITED LOCALLY (Ready for Deployment)  

---

## 1. Executive Summary & Audit Context

During Phase 3.3 deployment preparation, `scripts/telemetry_agent.py` was developed to provide a secure, authenticated, read-only bridge between the Management EC2 (`172.31.12.154:9090`) and the Application EC2 (`172.31.39.58`).

This audit reviews every line of code, evaluates file permission and traversal requirements on Ubuntu 24.04 LTS, verifies cryptographic and process isolation controls, and establishes why the service runs with absolute least privilege without ever requiring `root` or `sudo`.

---

## 2. Puppet Directory Traversal & Permission Audit (TASK 1)

### 2.1 Puppet File Hierarchy on Ubuntu 24.04 LTS
Puppet 8 / Puppet 9 AIO (All-in-One) packages create report state artifacts at:
`/opt/puppetlabs/puppet/cache/state/last_run_summary.yaml` (with fallback `/var/lib/puppet/state/last_run_summary.yaml`).

| Path Segment | Typical Owner | Typical Group | Typical Mode | Permissions | Traversal Requirement |
|:---|:---:|:---:|:---:|:---:|:---|
| `/` | `root` | `root` | `0755` | `rwxr-xr-x` | Traversal permitted for all users (`+x`) |
| `/opt` | `root` | `root` | `0755` | `rwxr-xr-x` | Traversal permitted for all users (`+x`) |
| `/opt/puppetlabs` | `root` | `root` | `0755` | `rwxr-xr-x` | Traversal permitted for all users (`+x`) |
| `/opt/puppetlabs/puppet` | `root` | `root` | `0755` | `rwxr-xr-x` | Traversal permitted for all users (`+x`) |
| `/opt/puppetlabs/puppet/cache` | `puppet` | `puppet` | `0755` or `0750` | `rwxr-xr-x` / `rwxr-x---` | Traversal requires `puppet` group if `0750` |
| `/opt/puppetlabs/puppet/cache/state` | `puppet` | `puppet` | `0750` | `rwxr-x---` | Traversal strictly restricted to `puppet` group |
| `last_run_summary.yaml` | `puppet` | `puppet` | `0644` or `0640` | `rw-r--r--` / `rw-r-----` | Read strictly restricted to `puppet` group if `0640` |

### 2.2 Traversal Failure Analysis
Under standard POSIX directory permissions, a process can only traverse into a subfolder if it possesses search/execute (`x`) permission on **every** directory in the full path.
If `/opt/puppetlabs/puppet/cache/state` is mode `0750` owned by `puppet:puppet`:
- An unprivileged user `cloudops-telemetry` without supplementary group `puppet` will encounter `PermissionError: [Errno 13] Permission denied` when attempting to open `last_run_summary.yaml`, even if the file itself has world-read mode `0644`.

### 2.3 Least-Privilege Remediation (No Root / No Sudo)
To maintain zero-trust principles, `cloudops-telemetry` must **NEVER** run as `root` or use `sudo`. The exact solution consists of:

1. **Supplementary Group Assignment:**
   Add `cloudops-telemetry` to both `nagios` and `puppet` groups:
   ```bash
   sudo usermod -aG nagios,puppet cloudops-telemetry
   ```
2. **Systemd Service Unit Configuration:**
   Enforce supplementary group activation in `/etc/systemd/system/cloudops-telemetry.service`:
   ```ini
   User=cloudops-telemetry
   Group=cloudops-telemetry
   SupplementaryGroups=nagios puppet
   ```
3. **POSIX ACL Fallback (if permissions are 0700):**
   If local site policy sets cache directory permissions to `0700 root:root`, use POSIX Access Control Lists without granting root privileges to the agent:
   ```bash
   sudo setfacl -m u:cloudops-telemetry:rx /opt/puppetlabs/puppet/cache
   sudo setfacl -m u:cloudops-telemetry:rx /opt/puppetlabs/puppet/cache/state
   sudo setfacl -m u:cloudops-telemetry:r /opt/puppetlabs/puppet/cache/state/last_run_summary.yaml
   ```

---

## 3. Telemetry Agent Code Review (TASK 4)

### 3.1 Line-by-Line Architecture in `scripts/telemetry_agent.py`

```python
# scripts/telemetry_agent.py architecture
class TelemetryRequestHandler(BaseHTTPRequestHandler):
    protocol_version = 'HTTP/1.1'
```

1. **Zero External Dependencies (Lines 18–26):**
   Imports only Python standard library modules: `os`, `sys`, `ssl`, `json`, `secrets`, `logging`, `http.server`.
   - *Impact:* Guarantees agent reliability on Ubuntu 24.04 LTS without virtualenvs or pip supply-chain exposure.

2. **Binding & Network Restriction (Lines 36–38):**
   ```python
   BIND_HOST = os.environ.get('TELEMETRY_BIND_HOST', '172.31.12.154')
   BIND_PORT = int(os.environ.get('TELEMETRY_PORT', '9090'))
   ```
   - Defaults strictly to the private VPC IP `172.31.12.154`. Never binds to `0.0.0.0` or public interfaces.

3. **Log Sanitization & Privacy (Lines 27–34, 57–61):**
   - Standard logging outputs ISO 8601 timestamps and client IP.
   - Overridden `log_message` prevents logging request headers, completely avoiding credential leakage.

4. **Timing-Safe Authentication (Lines 82–94):**
   ```python
   def check_auth(self):
       auth_header = self.headers.get('Authorization', '')
       if not auth_header.startswith('Bearer '):
           return False
       token = auth_header[7:].strip()
       return secrets.compare_digest(token, API_KEY)
   ```
   - Uses `secrets.compare_digest()` to ensure constant-time string comparison, mitigating side-channel timing attacks.

5. **Strict Endpoint Dispatching & Path Sanitization (Lines 95–136):**
   ```python
   path = self.path.split('?')[0].rstrip('/')
   ```
   - Query parameters are stripped. Traversal tokens (`../`) are impossible since matching is exact (`path == '/nagios/status'`).
   - Non-GET methods (`POST`, `PUT`, `DELETE`) return `405 Method Not Allowed`.
   - Unrecognized routes return `404 Not Found`.

6. **Memory Exhaustion Guard (Lines 48, 149–153, 181–185):**
   ```python
   MAX_FILE_BYTES = 10 * 1024 * 1024  # 10 MB limit
   if file_size > MAX_FILE_BYTES:
       self.send_json_response(500, {'error': 'File exceeds allowed size limit'})
   ```
   - Guard checks file size on disk before reading into memory, protecting the 4 GiB Management instance against DoS.

7. **Error Handling & State Reporting (Lines 137–196):**
   - File missing returns `503 Service Unavailable` with diagnostic path.
   - `PermissionError` is caught and returns `500 Permission denied reading file` without exposing stack traces.
   - Unhandled exceptions return generic `500 Internal server error reading telemetry`.

8. **TLS Server Initialization (Lines 200–220):**
   - Validates that `TELEMETRY_API_KEY` has at least 16 characters before starting.
   - Verifies existence of `TLS_CERT` and `TLS_KEY`.
   - Enforces `ssl.PROTOCOL_TLS_SERVER` with `ssl.TLSVersion.TLSv1_2` minimum.

---

## 4. Verification Check

| Security Check | Expected Behavior | Implementation Verification |
|:---|:---|:---:|
| Syntax & Bytecode Compilation | Compiles without syntax errors | **PASS** (`python -m py_compile` code 0) |
| HTTP/1.1 Keep-Alive | Reuses TCP connections efficiently | **PASS** (`protocol_version = 'HTTP/1.1'`) |
| Read-Only Enforced | `POST`/`PUT`/`DELETE` rejected | **PASS** (HTTP 405 Method Not Allowed) |
| Timing-Attack Protected | Constant time comparison | **PASS** (`secrets.compare_digest`) |
| Least Privilege Access | Unprivileged user | **PASS** (`cloudops-telemetry` + supplementary groups) |
