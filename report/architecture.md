# System Architecture Specification

**Course:** INT333 Advanced Configuration Management  
**Project:** Cloud Infrastructure Automation and Intelligent Server Monitoring System  
**Academic Degree:** B.Tech Computer Science and Engineering  
**Architecture Model:** Two-Tier Autonomous Cloud Topology (Master-Agent & Active Polling)  

---

## 1. Project Overview

The **Cloud Infrastructure Automation and Intelligent Server Monitoring System** is an enterprise-grade DevOps architecture engineered to eliminate configuration drift and minimize service downtime across cloud environments. Built on Amazon Web Services (AWS) Elastic Compute Cloud (EC2) running Ubuntu 24.04 LTS, the system unites declarative configuration management via **Puppet Core 9** with active health telemetry via **Nagios Core 4.5.9**.

---

## 2. Problem Statement

Modern cloud infrastructure suffers from three widespread operational vulnerabilities:
1. **Configuration Drift:** Manual updates and ad-hoc troubleshooting result in divergent host configurations that cause unrepeatable deployments and hard-to-debug crashes.
2. **Unmonitored Service Outages:** Production services (such as HTTP daemons or database listeners) frequently experience silent process failures that remain undetected until users complain.
3. **Insecure Exposure:** Internal administrative ports and database listeners are often bound to public IP interfaces (`0.0.0.0`) due to naive installation defaults, creating severe security vulnerabilities.

---

## 3. Architecture Objectives

- **Dual-Tier Separation:** Separate infrastructure governance and monitoring (Management node) from application workloads (Application node).
- **Declarative Desired-State Enforcement:** Enforce that Apache and MySQL daemons remain continuously active and correctly configured through Puppet.
- **Continuous Service Telemetry:** Actively probe application layer HTTP (port 80) and transport layer database sockets (port 3306) through Nagios Core.
- **Strict Network Isolation:** Restrict MySQL database socket availability exclusively to the private cloud network interface (`172.31.39.58`), protected by AWS Security Groups.
- **Automated Self-Healing:** Restore crashed or stopped daemons automatically during Puppet catalog convergence without manual administrator intervention.

---

## 4. Implemented Two-EC2 Architecture & Topology

The project is deployed across two dedicated AWS EC2 instances within an Amazon Virtual Private Cloud (VPC):

```mermaid
flowchart TD
    subgraph AdminWorkstation ["Administrator Workstation (Antigravity IDE)"]
        AdminSSH["Windows OpenSSH Client\n(int333-management / int333-application)"]
    end

    subgraph AWS_VPC ["AWS Virtual Private Cloud (172.31.0.0/16)"]
        subgraph MgmtServer ["Management Server (puppet) - 172.31.12.154"]
            PuppetMaster["Puppet Server 9.0.24.1\n(JVM Heap: 1 GB, Port: TCP 8140)"]
            NagiosCore["Nagios Core 4.5.9\n(Scheduler & Event Engine)"]
            NagiosPlugins["Nagios Plugins 2.4.12\n(check_ping, check_http, check_tcp)"]
            MgmtApache["Apache2 Dashboard\n(Port: TCP 80, Basic Auth Protected)"]
        end

        subgraph AppServer ["Application Server (appserver) - 172.31.39.58"]
            PuppetAgent["Puppet Agent 9\n(Node Identity: appserver)"]
            AppApache["Apache HTTP Server\n(Port: TCP 80, Custom Managed Page)"]
            AppMySQL["MySQL Community Server\n(Bound: 172.31.39.58:3306)"]
        end
    end

    AdminSSH -->|SSH Port 22| MgmtServer
    AdminSSH -->|SSH Port 22| AppServer
    AdminSSH -->|HTTP Port 80| MgmtApache
    AdminSSH -->|HTTP Port 80| AppApache

    PuppetAgent -->|TCP Port 8140\nmTLS Catalog Pull & Reports| PuppetMaster
    NagiosCore -->|ICMP Ping\nHost Availability| AppServer
    NagiosPlugins -->|TCP Port 80\ncheck_http Application Check| AppApache
    NagiosPlugins -->|TCP Port 3306\ncheck_tcp Socket Check| AppMySQL
```

---

## 5. Management Server Components (`puppet` / `172.31.12.154`)

The Management EC2 instance serves as the centralized control plane and telemetry engine:
* **Puppet Server (`puppetserver.service`):**
  * Version: Puppet Server 9.0.24.1 running on OpenJDK 21.
  * JVM Tuning: `-Xms1g -Xmx1g` (tuned specifically for 3.7 GiB system RAM to balance memory with Nagios).
  * Listening Port: TCP 8140.
  * Role: Authoritative CA, catalog compiler, node classification (`site.pp`), and fileserver.
* **Nagios Core (`nagios.service`):**
  * Version: Nagios Core 4.5.9 compiled from source.
  * Role: Centralized monitoring scheduler, event processor, and state tracker.
  * Configuration Files: `/usr/local/nagios/etc/nagios.cfg`, `/usr/local/nagios/etc/objects/appserver.cfg`, `/usr/local/nagios/etc/objects/appserver_services.cfg`.
* **Nagios Plugins:**
  * Location: `/usr/local/nagios/libexec/`.
  * Core Binaries: `check_ping`, `check_http`, `check_tcp`.
* **Management Web Dashboard:**
  * Apache 2.4 virtual host hosting the Nagios CGI web interface (`/nagios/`), secured with HTTP Basic Authentication.

---

## 6. Application Server Components (`appserver` / `172.31.39.58`)

The Application EC2 instance hosts the production workloads managed by configuration management:
* **Puppet Agent (`puppet.service`):**
  * Version: Puppet Agent 9.
  * Server Target: `puppet` (`172.31.12.154:8140`).
  * Certificate Name: `appserver` (authenticated via mutual TLS).
* **Apache HTTP Server (`apache2.service`):**
  * Target Port: TCP 80.
  * Managed Artifact: `/var/www/html/index.html` (declarative homepage template).
* **MySQL Database Server (`mysql.service`):**
  * Target Port: TCP 3306.
  * Network Binding: Strictly bound to private IP `172.31.39.58` via `/etc/mysql/mysql.conf.d/zz-private-network.cnf`.

---

## 7. Puppet Server-Agent Communication & Security

Puppet relies on an encrypted, authenticated Master-Agent workflow:
1. **Internal DNS / Host Resolution:** Both nodes maintain `/etc/hosts` mapping `172.31.12.154` to `puppet` and `172.31.39.58` to `appserver`.
2. **Mutual TLS Handshake (mTLS):** All communication occurs over TCP port 8140 encrypted via X.509 certificates.
3. **Certificate Signing Request (CSR):** During initial provisioning, `appserver` generated a CSR that was verified and signed by the Puppet CA (`puppetserver ca sign --certname appserver`).
4. **Catalog Compilation:** The agent submits host facts to the server; the server evaluates `site.pp`, compiles an abstracted resource dependency graph (the Catalog), and streams it back to the agent.
5. **Report Generation:** Following local catalog convergence, the agent transmits an execution report summarizing changes applied, corrective actions, and execution duration.

---

## 8. Puppet Configuration Management Workflow

```
[Administrator edits manifests locally]
                 │
                 ▼ (scp transfer)
[Puppet Server /etc/puppetlabs/code/environments/production/]
                 │
                 ├─ manifests/site.pp ─────> Node classification ('appserver')
                 ├─ modules/apache/   ─────> Package, Service, custom index.html
                 └─ modules/mysql/    ─────> Package, Service, zz-private-network.cnf
                 │
                 ▼ (TCP 8140 mTLS Catalog Request)
[Puppet Agent on appserver]
                 │
                 ├─ Inspects local systemd & file checksums
                 ├─ Detects state divergence (stopped daemons, modified files)
                 ├─ Applies corrective actions (systemctl start, file rewrite)
                 └─ Submits compliance report back to Server
```

---

## 9. Nagios Core Monitoring Architecture & Logic

Nagios Core executes scheduled active probes to establish infrastructure availability:

| Monitored Target | Check Command | Plugin Executed | Normal Interval | Retry Interval | Max Attempts |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Host: appserver** | `check-host-alive` | `check_ping -H 172.31.39.58 -w 3000.0,80% -c 5000.0,100% -p 5` | 5 min | 1 min | 5 |
| **Service: PING** | `check_ping` | `check_ping -H 172.31.39.58 -w 100.0,20% -c 500.0,60% -p 5` | 5 min | 1 min | 3 |
| **Service: HTTP Web Server** | `check_http` | `check_http -I 172.31.39.58` | 5 min | 1 min | 3 |
| **Service: MySQL TCP Port 3306** | `check_tcp` | `check_tcp -H 172.31.39.58 -p 3306` | 5 min | 1 min | 3 |

### State Transition Logic (SOFT vs. HARD)
* **SOFT State:** When an active probe fails for the first time (`attempt 1/3`), Nagios flags the failure as a temporary fluctuation. It switches to the 1-minute `retry_interval` without dispatching notifications.
* **HARD State:** If the service remains down for `max_check_attempts` consecutive checks (`attempt 3/3`), the state transitions to `HARD CRITICAL`. When the service recovers, it immediately transitions to `HARD OK`.

---

## 10. Failure Detection and Recovery Workflow

The self-healing feedback loop is illustrated below:

```mermaid
sequenceDiagram
    autonumber
    actor Admin as Chaos Simulator / Outage
    participant App as Application Node (appserver)
    participant Nagios as Nagios Core (puppet)
    participant Puppet as Puppet Server & Agent

    Admin->>App: Stop service (systemctl stop apache2/mysql)
    Note over App: Daemon socket closes immediately
    Nagios->>App: Probe TCP port (80 or 3306)
    App-->>Nagios: TCP RST (Connection refused)
    Nagios->>Nagios: Transition state: SOFT CRITICAL (1/3) -> HARD CRITICAL (3/3)
    Note over Nagios: Log CRITICAL state & update status.dat
    Puppet->>App: Execute Puppet Agent run (puppet agent -t)
    App->>App: Query systemctl is-active (Detects 'inactive')
    App->>App: Enforce desired state (systemctl start service)
    Note over App: Socket re-opens and begins listening
    Nagios->>App: Re-probe TCP port (80 or 3306)
    App-->>Nagios: TCP SYN-ACK / HTTP 200 OK
    Nagios->>Nagios: Transition state: HARD CRITICAL -> HARD OK (1/3)
    Note over Nagios: Log RECOVERY state in status.dat
```

---

## 11. Network Communication & Port Matrix

| Source | Destination | Protocol / Port | Service / Purpose | Access Policy |
| :--- | :--- | :--- | :--- | :--- |
| Admin Workstation | Management & Application | TCP 22 | OpenSSH Remote Administration | Restricted to Admin Public IP |
| Admin Workstation | Management EC2 | TCP 80 | Nagios Core CGI Web Dashboard | Basic Auth Protected |
| Admin Workstation | Application EC2 | TCP 80 | Public Web Homepage | Public / Open |
| Application EC2 | Management EC2 | TCP 8140 | Puppet Agent Catalog Pull & Reports | Private VPC Subnet Only (`172.31.0.0/16`) |
| Management EC2 | Application EC2 | ICMP | Nagios `check_ping` Host Availability | Private VPC Subnet Only |
| Management EC2 | Application EC2 | TCP 80 | Nagios `check_http` Application Probe | Private VPC Subnet Only |
| Management EC2 | Application EC2 | TCP 3306 | Nagios `check_tcp` Database Socket Probe | Private VPC Subnet Only (Strictly Blocked from Internet) |

---

## 12. Security Considerations

1. **Zero Secret Exposure in Repositories:** No SSH `.pem` private keys, AWS access keys, or database root passwords exist in Git-tracked repositories.
2. **Private Network Database Isolation:** MySQL is configured via `/etc/mysql/mysql.conf.d/zz-private-network.cnf` with `bind-address = 172.31.39.58`. It does not listen on public interfaces, preventing brute-force attacks from the internet.
3. **mTLS Infrastructure Authentication:** Puppet nodes authenticate mutually via X.509 certificates signed by the dedicated Puppet CA. Unauthenticated agents cannot request configuration catalogs.
4. **Credential-Free Monitoring:** Nagios validates MySQL using TCP socket reachability (`check_tcp -p 3306`). This validates process health and network responsiveness without storing database passwords in monitoring files.

---

## 13. Architectural Limitations

* **Single Control Plane:** The Management node hosts both Puppet Server and Nagios Core. If the Management node experiences hardware failure, configuration enforcement and monitoring will stall.
* **Agent Polling Interval:** Puppet Agent converges periodically (every 30 minutes by default) or via manual triggers. Downtime between service termination and the next catalog run is bounded by the polling cycle.
* **Socket vs. Query Scope:** The `check_tcp` database probe validates that the MySQL daemon is accepting connections, but does not perform authenticated query execution.
