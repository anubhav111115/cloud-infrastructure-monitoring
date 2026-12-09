# Phase 3.3 — AWS Security Plan

**Document Status:** PRE-IMPLEMENTATION ASSESSMENT — Planning only. No AWS changes performed.  
**Prepared:** 2026-11-25

> [!CAUTION] This document describes security controls to be **reviewed and approved** before any implementation. No changes to security groups, IAM, or EC2 instances are authorized without explicit sign-off.

---

## 1. Network Security Architecture

### 1.1 Private VPC Communication (Recommended)

All telemetry traffic between the CloudOps backend and the Management EC2 must remain within the **AWS VPC private network** (`172.31.0.0/16`). The public IP addresses of both instances **must not** be used for telemetry.

```
Backend (appserver: 172.31.39.58)
    │
    │  HTTPS :9090 (private VPC only)
    ▼
Telemetry Agent (puppet: 172.31.12.154)
    ├── /nagios/status   → serves status.dat content
    └── /puppet/summary  → serves last_run_summary.yaml content
```

**Key principle:** The telemetry agent must bind to the **private IP only** (`172.31.12.154`), never to `0.0.0.0` or the public IP.

---

## 2. Security Group Requirements

### 2.1 Management EC2 Security Group — Required Inbound Rules

| Rule | Protocol | Port | Source | Purpose |
|:---|:---|:---|:---|:---|
| Telemetry agent inbound | TCP | 9090 | `172.31.39.58/32` (Application EC2 private IP only) | CloudOps backend polling telemetry |
| SSH (existing) | TCP | 22 | Operator IP only | Admin access |
| Nagios Web UI | TCP | 80 | Operator IP only | Admin access to Nagios CGI — **not public** |
| Puppet agent inbound | TCP | 8140 | `172.31.39.58/32` | Puppet catalog requests |

> [!IMPORTANT] The telemetry port (9090) must be restricted to `172.31.39.58/32` — the Application EC2 private IP — not to `0.0.0.0/0`. Exposing Nagios data publicly would constitute a security violation.

### 2.2 Application EC2 Security Group — Required Outbound Rules

| Rule | Protocol | Port | Destination | Purpose |
|:---|:---|:---|:---|:---|
| Telemetry polling | TCP | 9090 | `172.31.12.154/32` | Outbound to telemetry agent |

> [!NOTE] Outbound rules in AWS default VPC SGs are permissive (`0.0.0.0/0` allow all). An explicit restrictive outbound rule is best practice but may not be required by default.

---

## 3. Telemetry Agent Authentication

The telemetry HTTP agent must require authentication on every request. Two acceptable approaches are described.

### Option A — Shared API Key (Recommended for this project scope)
- A randomly generated 64-character hex token stored as an environment variable on both sides.
- Backend sends: `Authorization: Bearer <TELEMETRY_API_KEY>` header on every request.
- Agent validates the header; rejects with `HTTP 401` if missing or mismatched.
- Key must be stored in `.env` (not committed to Git) on the backend and as an environment variable or systemd `EnvironmentFile` on the Management EC2.

### Option B — Mutual TLS (mTLS)
- Backend and agent each present a certificate signed by a shared private CA.
- Agent validates the client certificate before serving any data.
- More complex to set up but stronger assurance.
- Recommended if the project is extended to production.

---

## 4. HTTPS / TLS

The telemetry agent must serve over **HTTPS**, not plain HTTP, even within the VPC.

| Approach | Complexity | Recommendation |
|:---|:---|:---|
| Self-signed certificate (private CA) | Low | ✅ Acceptable for academic project |
| AWS Certificate Manager (ACM) | Medium | Only for public ALB — not applicable here |
| Let's Encrypt | Requires public domain | ❌ Not applicable for private VPC |

For a self-signed certificate:
1. Generate a private CA certificate on the Management EC2.
2. Sign the telemetry agent server certificate with the private CA.
3. Distribute the CA certificate to the backend so it can verify the connection.
4. Store the CA cert in `backend/certs/vpc_ca.crt` (Git-ignored).

---

## 5. Secret Management

### 5.1 Secrets Required

| Secret | Purpose | Storage Location |
|:---|:---|:---|
| `TELEMETRY_API_KEY` | Authenticates backend to telemetry agent | Backend `.env` + EC2 EnvironmentFile |
| `DB_PASSWORD` (production) | Connects backend to production MySQL | EC2 EnvironmentFile (not Git) |
| `JWT_ACCESS_SECRET` | Signs access tokens | EC2 EnvironmentFile |
| `JWT_REFRESH_SECRET` | Signs refresh tokens | EC2 EnvironmentFile |
| TLS private key for telemetry agent | HTTPS server key | EC2 filesystem, restricted permissions (600) |

### 5.2 What Must Never Be Committed to Git

- `.env` files (already in `.gitignore`)
- `infrastructure_inventory.local.md` (already in `.gitignore`)
- Any `.pem` key file
- Any certificate private key

> [!CAUTION] The local `.env` currently contains a plaintext `DB_PASSWORD`. This is acceptable for local development. On EC2, secrets must be injected via systemd `EnvironmentFile`, AWS Secrets Manager, or SSM Parameter Store — never hardcoded in application code or committed to the repository.

### 5.3 Recommended AWS Secret Storage (Optional Enhancement)

| Service | Use Case |
|:---|:---|
| AWS Systems Manager Parameter Store (SecureString) | Store `DB_PASSWORD`, `JWT_*`, `TELEMETRY_API_KEY` |
| AWS Secrets Manager | Automatic rotation for database credentials |
| EC2 Instance Profile (IAM) | Grant the EC2 instance permission to read SSM parameters — avoids hardcoded credentials |

---

## 6. IAM Considerations

If the backend accesses AWS services (e.g., SSM Parameter Store), an EC2 Instance Profile with least-privilege IAM policies is required.

| IAM Action | Purpose | Required |
|:---|:---|:---|
| `ssm:GetParameter` | Read secrets from Parameter Store | Only if using SSM |
| `secretsmanager:GetSecretValue` | Read secrets from Secrets Manager | Only if using Secrets Manager |
| `ec2:DescribeInstances` | Optional: auto-discover EC2 metadata | Not required for current design |

> [!NOTE] The current design does not require any IAM API calls. The telemetry agent uses a simple shared API key within the VPC. IAM is only needed if secrets are moved to Parameter Store.

---

## 7. Firewall Rules Summary

| Component | Binds to | Allowed from | Blocked from |
|:---|:---|:---|:---|
| Telemetry agent (port 9090) | `172.31.12.154` (private) | `172.31.39.58/32` only | Internet, `0.0.0.0/0` |
| Nagios Web UI (port 80) | `172.31.12.154` | Operator IP only | Internet |
| Puppet Server (port 8140) | `172.31.12.154` | `172.31.39.58/32` only | Internet |
| Backend API (port 5000) | `appserver` | Frontend origin only | Direct internet |
| MySQL (port 3306) | `172.31.39.58` (private) | `172.31.39.58` local only | Internet, Management EC2 |

---

## 8. Network Exposure Risks

| Risk | Likelihood | Impact | Mitigation |
|:---|:---|:---|:---|
| Telemetry agent port exposed publicly | Medium (misconfigured SG) | High — exposes Nagios data | Bind to private IP; SG rule restricts to appserver |
| API key leaked via Git | Low (`.env` in `.gitignore`) | High | Rotate immediately if exposed; use Secrets Manager |
| Nagios Web UI exposed publicly | Medium | Medium — reveals infrastructure topology | SG inbound port 80 restricted to operator IPs |
| Man-in-the-middle on VPC traffic | Low (AWS encrypts VPC traffic) | Medium | HTTPS + cert validation adds defence-in-depth |
| Long-lived API key not rotated | High (manual process) | Medium | Document rotation procedure; consider Secrets Manager |

---

## 9. Credential Rotation Procedure

1. Generate a new `TELEMETRY_API_KEY` (64 hex chars): `openssl rand -hex 32`
2. Update the EnvironmentFile on Management EC2 and restart the telemetry agent.
3. Update the backend `.env` or SSM Parameter and restart the backend.
4. Verify monitoring sync succeeds after rotation.
5. Record rotation date in `activity_logs`.

---

## 10. Audit Logging

| Event | Logged to | Current State |
|:---|:---|:---|
| Sync triggered by user | `activity_logs` table | ✅ Via RBAC middleware |
| Sync failure (adapter error) | No dedicated log | ❌ Needs `sync_error_logs` table |
| Telemetry agent request | Agent access log | ❌ To be configured on EC2 |
| Security group change | AWS CloudTrail | ✅ AWS-native (always-on) |
| EC2 SSH login | `/var/log/auth.log` | ✅ OS-native |
