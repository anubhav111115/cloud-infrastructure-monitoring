# Phase 3.3 — Updated AWS Infrastructure Reference

**Document Version:** 2.0 (Post-AWS Console Screenshot Verification)  
**Date:** 2026-11-25  
**Scope:** Authoritative Infrastructure Parameters for Management and Application EC2  

---

## 1. Authoritative Instance Inventory

The following instance parameters have been confirmed directly from the latest AWS Console screenshots provided by the project owner:

| Parameter | Management Node (`Management`) | Application Node (`INT333-Application-Server`) | Classification |
|:---|:---|:---|:---:|
| **AWS Instance Name** | `Management` | `INT333-Application-Server` | **Confirmed from Screenshot** |
| **Instance ID** | `MANAGEMENT_INSTANCE_ID` | `APPLICATION_INSTANCE_ID` | **Confirmed from Screenshot** |
| **Instance State** | `Running` | `Running` | **Confirmed from Screenshot** |
| **Instance Type** | `c7i-flex.large` (2 vCPU, 4.0 GiB RAM) | `t3.small` (2 vCPU, 2.0 GiB RAM) | **Confirmed from Screenshot** |
| **VPC ID** | `vpc-036a2cb9fa3187b62` | `vpc-036a2cb9fa3187b62` | **Confirmed from Screenshot** |
| **Subnet ID** | Same VPC Subnet pool | Same VPC Subnet pool | **Confirmed from Screenshot** |
| **Region / AZ** | `us-east-1` (US East, N. Virginia) | `us-east-1` (US East, N. Virginia) | **Confirmed from Screenshot** |
| **Private IPv4** | `172.31.12.154` | `172.31.39.58` | **Confirmed from Screenshot** |
| **Private DNS** | `ip-172-31-12-154.ec2.internal` | `ip-172-31-39-58.ec2.internal` | **Confirmed from Screenshot** |
| **Public IPv4** | `MANAGEMENT_PUBLIC_IP` | `APPLICATION_PUBLIC_IP` | **Confirmed from Screenshot** |
| **Historical Public IP** | `MANAGEMENT_PUBLIC_IP` (Deprecated / Released) | `APPLICATION_PUBLIC_IP` (Deprecated / Released) | **Historical Record** |
| **Operating System** | Ubuntu 24.04.5 LTS (Noble Numbat) | Ubuntu 24.04.5 LTS (Noble Numbat) | **Previous Documentation** |
| **Assigned Services** | Puppet Server 9.0.24.1, Nagios Core 4.5.9, Apache | Apache Web Server, MySQL 8.0.46 | **Previous Documentation** |
| **Internal Hostnames** | `puppet` | `appserver` | **Previous Documentation** |

---

## 2. Dynamic vs. Static Addressing Rules

> [!IMPORTANT]
> **Strict Internal Communication Rule:**
> All internal telemetry, database queries, and inter-instance communications **must exclusively use the private IPv4 addresses**:
> - Management Node: `172.31.12.154`
> - Application Node: `172.31.39.58`
> 
> Public IPv4 addresses (`MANAGEMENT_PUBLIC_IP` and `APPLICATION_PUBLIC_IP`) are dynamic in standard AWS VPC deployments without Elastic IP (EIP) allocation. They are subject to change whenever instances are stopped and restarted. Under no circumstances should backend telemetry adapters target public IPs.

---

## 3. Discrepancy & Deprecation Audit

The following outdated references were identified in previous project audits and updated across all active adapters and deployment documentation:

1. **Management Public IP:**
   - Previous: `MANAGEMENT_PUBLIC_IP`
   - Current: `MANAGEMENT_PUBLIC_IP`
   - Files updated: `infrastructure_inventory.local.md`, `mockMonitoringAdapter.js`, `nagiosLiveAdapter.js`, `report/phase3_3_current_architecture.md`.
2. **Application Public IP:**
   - Previous: `APPLICATION_PUBLIC_IP`
   - Current: `APPLICATION_PUBLIC_IP`
   - Files updated: `infrastructure_inventory.local.md`, `mockMonitoringAdapter.js`, `nagiosLiveAdapter.js`, `puppetLiveAdapter.js`, `report/phase3_3_deployment_rollback_plan.md`, `report/phase3_3_implementation_roadmap.md`.
3. **Instance Type Verification:**
   - Management instance type confirmed as `c7i-flex.large` (Compute-optimized modern Intel Xeon, 4 GiB RAM), providing ample headroom for the Puppet JVM heap (1.0 GiB) and Nagios Core checks.
   - Application instance type confirmed as `t3.small` (General purpose burstable, 2.0 GiB RAM), requiring disciplined memory allocation for Apache, MySQL, and Node.js.
