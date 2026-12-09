# AWS Infrastructure Inventory & Role Architecture

**Course:** INT333 – Advanced Configuration Management  
**Project:** Cloud Infrastructure Automation and Intelligent Server Monitoring System  
**Repository Policy:** This document is tracked in version control. Per cloud security requirements, live public IPv4 addresses, access keys, and credentials are omitted. Environment-specific runtime details are recorded locally in the Git-ignored file `infrastructure_inventory.local.md`.

---

## 1. Cloud Architecture Overview (2-Node Topology)

To optimize resource utilization across available cloud resources while fulfilling all project learning and evaluation objectives, the architecture uses a two-tier model:

```
+-----------------------------------------------------------------------------------+
| AWS VPC (Ubuntu 24.04 LTS Architecture)                                           |
|                                                                                   |
|  +-------------------------------------+   Puppet Catalog & Reports (Port 8140)   |
|  |     MANAGEMENT SERVER               |<======================================+  |
|  |  * Role: Puppet Master & Monitor    |                                       |  |
|  |  * OS: Ubuntu 24.04 LTS             |   Nagios Health Checks                |  |
|  |  * Hostname: mgmt.internal.local    |   - ICMP Ping                         |  |
|  |  * Services:                        |   - HTTP (Port 80)                    |  |
|  |      - puppetserver                 |   - MySQL TCP (Port 3306)             |  |
|  |      - nagios                       |------------------------------------+  |  |
|  |      - apache2 (Nagios Web UI)      |                                    |  |  |
|  +-------------------------------------+                                    |  |  |
|                                                                             v  v  |
|                                            +-------------------------------------+|
|                                            |     APPLICATION SERVER              ||
|                                            |  * Role: Web & Database Workload    ||
|                                            |  * OS: Ubuntu 24.04 LTS             ||
|                                            |  * Hostname: app.internal.local     ||
|                                            |  * Services:                        ||
|                                            |      - puppet-agent                 ||
|                                            |      - apache2 (Web service)        ||
|                                            |      - mysql-server (Database)      ||
|                                            +-------------------------------------+|
+-----------------------------------------------------------------------------------+
```

---

## 2. Server Roles and Operating System Specifications

### Node 1: Management Server
- **Role:** Configuration Management Master & Centralized Monitoring Node
- **Operating System:** Ubuntu 24.04 LTS (Noble Numbat)
- **Assigned Internal Hostname:** `mgmt.internal.local`
- **Private IP Address:** `[VPC Private IP - Discovered via 'hostname -I']`
- **Managed Daemons & Ports:**
  - `puppetserver`: TCP 8140 (Inbound from Application Server only)
  - `nagios`: Local monitoring scheduler and event handler
  - `apache2`: TCP 80 (Nagios Web Dashboard)
- **Monitoring Scope:** Hosts Nagios Core engine and executes health probes against the Application node.

---

### Node 2: Application Server
- **Role:** Dual-tier Application Workload Node (Web + Database)
- **Operating System:** Ubuntu 24.04 LTS (Noble Numbat)
- **Assigned Internal Hostname:** `app.internal.local`
- **Private IP Address:** `[VPC Private IP - Discovered via 'hostname -I']`
- **Managed Daemons & Ports:**
  - `puppet-agent`: Outbound sync to Management node on port 8140
  - `apache2`: TCP 80 (Public/VPC Web traffic serving managed homepage)
  - `mysql-server`: TCP 3306 (Internal VPC access restricted; monitored by Nagios over TCP socket)
- **Configuration Management Scope:** Enforced continuously by Puppet Agent pulling catalogs from the Management node.

---

## 3. Network and Security Group Specification

| Source | Destination | Protocol / Port | Purpose | Access Scope |
| :--- | :--- | :--- | :--- | :--- |
| Admin Workstation | Management & App Nodes | TCP 22 (SSH) | Remote administration | Restricted to Admin IP |
| Application Node | Management Node | TCP 8140 | Puppet Agent catalog & report traffic | Private VPC internal only |
| Management Node | Application Node | ICMP (Ping) | Nagios host availability check | Private VPC internal only |
| Management Node / Admin | Application Node | TCP 80 (HTTP) | Web service testing and Nagios `check_http` | VPC / Restricted Web |
| Management Node | Application Node | TCP 3306 (MySQL) | Nagios `check_tcp` port availability | Private VPC internal only (No public exposure) |
| Admin Workstation | Management Node | TCP 80 (HTTP) | Nagios Core Web UI access | Admin Web |

---

## 4. Local Environment File Reference

All live public IP addresses, SSH aliases, and session parameters are maintained in:
- `Cloud-Infrastructure-Monitoring/infrastructure_inventory.local.md` *(Ignored by Git)*
