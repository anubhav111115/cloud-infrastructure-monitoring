# Phase 3.3 — Updated AWS Network & Security Group Plan

**VPC ID:** `vpc-036a2cb9fa3187b62` (Region: `us-east-1`)  
**Status:** PROPOSED & PREPARED (Awaiting Explicit Approval)  

---

## 1. VPC Architecture & Subnet Routing

Both instances are confirmed to belong to the identical AWS VPC: `vpc-036a2cb9fa3187b62`.
- **Management EC2 Private IP:** `172.31.12.154`
- **Application EC2 Private IP:** `172.31.39.58`
- **VPC CIDR Block:** `172.31.0.0/16` (Default AWS VPC)

### Routing Verification
Because both instances share the default VPC route table (`172.31.0.0/16 -> local`), internal routing between `172.31.12.154` and `172.31.39.58` is natively handled by the AWS VPC software-defined network fabric. Previously recorded ICMP latency was **0.74 ms – 0.96 ms** with 0% packet loss. No VPC peering, transit gateway, or route table modification is necessary.

---

## 2. Proposed Security Group Modification

To permit the Application EC2 to poll telemetry from the Management EC2, **one minimal inbound rule** must be added to the Management EC2 Security Group.

### Proposed Inbound Rule (Management EC2 Security Group)
| Parameter | Value | Rationale |
|:---|:---|:---|
| **Type** | Custom TCP | Telemetry HTTPS transport |
| **Protocol** | TCP | Required for HTTPS socket |
| **Port Range** | `9090` | Telemetry agent dedicated port |
| **Source** | `172.31.39.58/32` | **Strict CIDR lock** to Application EC2 private IP only |
| **Description** | CloudOps Telemetry Agent Inbound from App Server | Auditable justification |

> [!CAUTION]
> **Prohibited Configurations:**
> - NEVER set the source to `0.0.0.0/0` (Internet).
> - NEVER set the source to public IP `APPLICATION_PUBLIC_IP/32` (traffic within the same VPC should not route via public NAT/IGW).
> - NEVER set the source to broad subnet CIDRs (e.g. `172.31.0.0/16`) if tighter `/32` binding is possible.

### Outbound Rule Verification (Application EC2 Security Group)
- AWS Security Groups allow all outbound traffic (`0.0.0.0/0`) by default.
- If outbound rules are locked down in production: Ensure outbound TCP `9090` to destination `172.31.12.154/32` is permitted.

---

## 3. Host Firewall Verification (Ubuntu `ufw`)

If Ubuntu Uncomplicated Firewall (`ufw`) or `iptables` is active on Management EC2:
```bash
# Verification command (read-only):
sudo ufw status verbose

# Proposed rule (if ufw is enabled):
sudo ufw allow from 172.31.39.58 to 172.31.12.154 port 9090 proto tcp comment 'CloudOps Telemetry Agent'
```

---

## 4. Connection Failure & Network Timeout Handling

The Node.js backend client implements comprehensive connection failure handling:
1. **Timeout Guard:** Configured with a 5000ms socket timeout (`TELEMETRY_TIMEOUT_MS`). Prevents thread pool exhaustion if the Management node experiences high load.
2. **Backoff & Jitter:** Sync failures increment retry counters without hanging the HTTP event loop.
3. **Audit Trail:** Network timeouts and `ECONNREFUSED` events are sanitized (no tokens logged) and persisted to `sync_error_logs` in MySQL for operator inspection via `/api/v1/monitoringSync/errors`.
