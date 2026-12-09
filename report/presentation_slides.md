# Slide Deck: Cloud Infrastructure Automation and Intelligent Server Monitoring System

**Course Code:** INT333 — Advanced Configuration Management  
**Format:** Presentation Import Compatible (PowerPoint / Gamma / Marp / Google Slides)  
**Total Slides:** 10  
**Target Duration:** 5–7 Minutes  

---

<!-- SLIDE 1 -->
# Slide 1: Title & Academic Identity

## Cloud Infrastructure Automation and Intelligent Server Monitoring System
### A Two-Tier Autonomous Architecture with Puppet 9 & Nagios Core 4.5.9 on AWS EC2

---

### Candidate & Institution Details
* **Course Code:** INT333 — Advanced Configuration Management
* **Department:** Department of Computer Science & Engineering
* **Degree:** Bachelor of Technology in Computer Science & Engineering
* **Student Name:** `[Candidate Name Placeholder]`
* **Registration Number:** `[Registration Number Placeholder]`
* **Faculty Supervisor:** `[Supervisor Name / Designation Placeholder]`
* **Academic Term:** November 2026

---

### Speaker Notes
> "Respected examiners, faculty members, and colleagues, welcome to my INT333 capstone project defense titled 'Cloud Infrastructure Automation and Intelligent Server Monitoring System'. This project presents an end-to-end autonomous infrastructure deployed on Amazon Web Services, combining declarative configuration management via Puppet 9 with active synthetic observability via Nagios Core 4.5.9 to eliminate configuration drift and achieve rapid self-healing."

---

<!-- SLIDE 2 -->
# Slide 2: Problem Statement & Objectives

## The Operational Challenge in Cloud Computing

### Key Industry Pain Points
* **Configuration Drift:** Silent, unauthorized divergences between runtime state and baseline standards due to manual hotfixes.
* **Imperative Scripting Fragility:** Shell scripts lack native idempotency; rerunning them risks corrupted files or duplicate configs.
* **Silent Server Outages:** Unmonitored daemons crash silently (kernel OOM kills, resource starvation), elevating Mean Time to Detect (MTTD).
* **Network Exposure Risks:** Insecure default database configurations binding to loopback (`127.0.0.1`) or open internet (`0.0.0.0`).

---

### Core Project Objectives
1. **Automate:** Enforce desired state convergence using Puppet Master-Agent topology.
2. **Observe:** Actively poll host liveliness, web health, and database sockets using Nagios Core.
3. **Self-Heal:** Detect simulated service failures and automatically restore baseline compliance.
4. **Secure:** Restrict database exposure strictly to private cloud networking (`172.31.39.58:3306`).
5. **Verify Idempotency:** Mathematically prove that repeated catalog applications produce zero drift.

---

### Speaker Notes
> "In enterprise cloud operations, infrastructure drift and unmonitored service crashes represent major availability risks. Traditional bash scripts are imperative and brittle—they tell a machine how to run commands rather than what the end state must be. Our primary goal was to construct a closed-loop system: Puppet continuously enforces desired state, while Nagios Core actively monitors services over internal AWS VPC networking, detecting failures and verifying automated remediation."

---

<!-- SLIDE 3 -->
# Slide 3: Technologies Used

## Selected Technology Stack & Architectural Roles

| Layer / Domain | Selected Technology | Version | Architectural Responsibility |
| :--- | :--- | :--- | :--- |
| **Cloud Infrastructure** | AWS EC2 (Virtual Private Cloud) | Ubuntu 24.04 LTS | Scalable cloud compute, security group network filtering |
| **Configuration Engine** | Puppet Server & Puppet Agent | 9.0.24.1 / 9.x | Declarative state enforcement, mTLS CA, catalog compilation |
| **Monitoring Daemon** | Nagios Core & Nagios Plugins | 4.5.9 / 2.4.12 | Active synthetic polling, state machine, external command FIFO |
| **Web Server Tier** | Apache HTTP Server | 2.4.58 | Project landing portal (`appserver`) & Nagios Web GUI (`puppet`) |
| **Database Server Tier** | MySQL Server | 8.0.40 | Backend database service bound strictly to internal private IP |
| **Runtime & JVM** | OpenJDK / Ruby / POSIX Shell | 21 / 3.x / Bash | Execution runtimes for Puppet Server JVM and Nagios plugins |

---

### Technology Selection Rationale
* **Puppet over Ansible:** True agent-based autonomous pull model; clients independently reconcile drift without requiring external push access.
* **Nagios over Passive Logs:** Active, synthetic polling verifies external reachability and socket responsiveness rather than relying on log tailing.
* **Native Ubuntu 24.04 LTS:** Modern kernel 6.8 with enterprise systemd service management and TLS 1.3 cryptographic support.

---

### Speaker Notes
> "Our technology stack combines industry-standard enterprise tools. We chose Puppet 9 for its pull-based, agent-driven model, ensuring that nodes pull catalogs and self-heal autonomously. For observability, Nagios Core was compiled from source for lightweight, zero-overhead synthetic probing. We run Ubuntu 24.04 LTS on both nodes, managing Apache 2.4 and MySQL 8.0 with JVM memory tuning on the Puppet Server."

---

<!-- SLIDE 4 -->
# Slide 4: AWS Two-EC2 Architecture

## Network Topology & VPC Segmentation

```
+---------------------------------------------------------------------------------+
|                                AWS VPC (172.31.0.0/16)                          |
|                                                                                 |
|  +------------------------------------+   +------------------------------------+|
|  |     Management EC2 (puppet)        |   |    Application EC2 (appserver)     |  |
|  |     Private IP: 172.31.12.154      |   |    Private IP: 172.31.39.58        |  |
|  |     Public IP: MANAGEMENT_PUBLIC_IP       |   |    Public IP: APPLICATION_PUBLIC_IP        |  |
|  |                                    |   |                                    |  |
|  |  * Puppet Server (JVM - Port 8140) |   |  * Puppet Agent 9 (Systemd)        |  |
|  |  * Nagios Core 4.5.9 Daemon        |   |  * Apache2 Web Server (Port 80)    |  |
|  |  * Nagios Web Dashboard (/nagios)  |   |  * MySQL Server (172.31.39.58:3306)|  |
|  +------------------------------------+   +------------------------------------+|
|                   |                                         ^                   |
|                   |==== Puppet Catalog Sync (TCP 8140) =====|                   |
|                   |==== Active ICMP Echo / Ping ===========|                   |
|                   |==== Active HTTP Health Checks (TCP 80) =|                   |
|                   |==== MySQL Socket Checks (TCP 3306) =====|                   |
+---------------------------------------------------------------------------------+
```

---

### Network Security & Access Control
* **Public Boundary:** Ingress restricted to SSH (port 22) via RSA 4096-bit key pair (`int333-key.pem`) and Nagios Web UI (port 80) with HTTP Basic Authentication.
* **Internal VPC Boundary:** Application ports (8140 and 3306) restricted strictly to private IPs; MySQL is completely shielded from public internet ingress.
* **Static Host Resolution:** Deterministic `/etc/hosts` entries on both nodes (`puppet.ec2.internal` and `appserver.ec2.internal`).

---

### Screenshot / Evidence Reference
* *Evidence File:* [report/architecture.md](file:///c:/Academic%20Projects/Devops%20Project/Cloud-Infrastructure-Monitoring/report/architecture.md)
* *Terminal Validation:* `ssh int333-management` (172.31.12.154) & `ssh int333-application` (172.31.39.58).

---

### Speaker Notes
> "This slide illustrates our two-tier AWS architecture. Both instances reside in an isolated VPC subnet. The Management EC2 instance acts as the central control plane, hosting Puppet Server and Nagios Core. The Application EC2 instance hosts our production web and database workloads. Notice the network flows: Puppet catalogs are delivered over port 8140 via mutual TLS, while Nagios performs ICMP, HTTP, and TCP checks exclusively over private IP routes."

---

<!-- SLIDE 5 -->
# Slide 5: Puppet Server-Agent Architecture

## Public Key Infrastructure & The Catalog Lifecycle

```
[ Application Node: appserver ]                       [ Management Node: puppet ]
           |                                                      |
           | ----- 1. Facter System Fact Discovery -------------> |
           |        (OS, Memory, Interfaces, Hostname)            |
           |                                                      |
           | <---- 2. Mutual TLS Handshake (mTLS Port 8140) ----> |
           |        (X.509 Signed CA Certificate Check)           |
           |                                                      |
           |                                                      | -- 3. Parse site.pp & Classes
           |                                                      | -- 4. Build Dependency Graph
           |                                                      | -- 5. Compile Catalog DAG
           |                                                      |
           | <---- 6. Encrypted Catalog Transmission ------------ |
           |                                                      |
           | -- 7. Query Local System Providers                   |
           | -- 8. Apply Delta Reconciliations (if drift)         |
           |                                                      |
           | ----- 9. Send Execution Compliance Report ---------> |
```

---

### Key Operational Characteristics
* **mTLS Security:** Puppet Server operates an internal Certificate Authority; certificates signed via `puppetserver ca sign --certname appserver.ec2.internal`.
* **JVM Heap Optimization:** Tuned in `/etc/default/puppetserver` to `-Xms1g -Xmx1g`, stabilizing memory utilization on AWS `t2.medium`.
* **Central Classification:** `site.pp` cleanly assigns `include apache` and `include mysql` to `appserver.ec2.internal`.

---

### Speaker Notes
> "Puppet's architecture is built on a secure 5-step lifecycle. First, Facter on the application server collects hardware and network facts. Second, an mTLS cryptographic handshake authenticates the agent using certificates signed by the Puppet CA. Third, the master evaluates node definitions in site.pp and compiles a declarative Directed Acyclic Graph—the Catalog. Finally, the agent applies the catalog locally, enforcing compliance, and sends back a signed audit report."

---

<!-- SLIDE 6 -->
# Slide 6: Puppet-Managed Apache & MySQL

## Declarative Manifests & The Precedence Breakthrough

### 1. Apache Module (`modules/apache`)
* Declaratively manages `Package['apache2']`, `Service['apache2']`, and `File['/var/www/html/index.html']`.
* Uses `notify => Service['apache2']` to trigger automatic service reload whenever HTML source code changes.

---

### 2. MySQL Module & Configuration Precedence (`modules/mysql`)
* **The Engineering Problem:** Default Ubuntu MySQL packages include configuration files in `/etc/mysql/mysql.conf.d/` in strict ASCII alphabetical order. Default `mysqld.cnf` binds to `127.0.0.1`. Initial attempts using `99-private-network.cnf` were overridden by default package configurations.
* **The Idempotent Solution:**
  1. Purge legacy configuration: `File['/etc/mysql/mysql.conf.d/99-private-network.cnf'] { ensure => absent }`.
  2. Deploy high-precedence override: `File['/etc/mysql/mysql.conf.d/zz-private-network.cnf']` containing `bind-address = 172.31.39.58`.
  3. ASCII sorting guarantees `zz` evaluates after `mysqld.cnf`, enforcing the private IP binding.
  4. Automatic daemon restart via `notify => Service['mysql']`.

---

### Terminal Verification
```bash
# Socket confirmed listening strictly on internal private IP:
$ ss -tulpn | grep 3306
tcp  LISTEN 0  151  172.31.39.58:3306  0.0.0.0:*  users:(("mysqld",pid=6076,fd=23))
```

---

### Speaker Notes
> "On this slide, we examine our Puppet modules. In particular, we solved a critical MySQL configuration precedence issue. Default Ubuntu MySQL configurations read configuration directories alphabetically, causing default loopback settings in mysqld.cnf to override custom configs. We engineered our Puppet module to purge legacy configs and deploy 'zz-private-network.cnf'. Because 'zz' is alphabetically last, our private IP binding is guaranteed to take precedence without modifying vendor files."

---

<!-- SLIDE 7 -->
# Slide 7: Nagios Core Monitoring Architecture

## Active Probing Engine & Dual-State Machine

### Object Configuration Structure
* **Host Definition (`appserver.cfg`):** Defines `appserver` (`172.31.39.58`) with `max_check_attempts 3`, `check_interval 1 min`, and `retry_interval 1 min`.
* **Service Definitions (`appserver_services.cfg`):**
  1. `PING`: Tests ICMP latency (Warning: 100ms, Critical: 500ms).
  2. `HTTP Web Server`: Runs `check_http -p 80 -u /index.html` (validates HTTP 200 OK).
  3. `MySQL TCP Port 3306`: Runs `check_tcp -p 3306` (validates port reachability without credentials).

---

### The Nagios State Machine: Suppressing False Alarms
```
[ Normal Operation ] ---> Check Fails (Attempt 1/3) ---> [ SOFT CRITICAL ] (No notification)
                                                                |
                                                         Check Fails (Attempt 2/3)
                                                                |
                                                         Check Fails (Attempt 3/3)
                                                                |
                                                                v
                                                         [ HARD CRITICAL ] (Trigger Alerts)
                                                                |
                                                         Service Recovers (Exit 0)
                                                                v
                                                         [ HARD OK State ] (Recovery Alert)
```

---

### Fast Execution via Command Pipe
* Forced immediate checks submitted via `/usr/local/nagios/var/rw/nagios.cmd` using `SCHEDULE_FORCED_SVC_CHECK`.

---

### Speaker Notes
> "To achieve real-time visibility, we compiled Nagios Core 4.5.9 from source. We monitor three vital application services: ICMP ping, HTTP on port 80, and MySQL TCP on port 3306. Crucially, Nagios utilizes a dual-state machine: when a service fails, it enters a temporary 'SOFT' state and retries every minute. Only after three consecutive failures does it transition to a 'HARD' critical state, eliminating false-positive alerts caused by network blips."

---

<!-- SLIDE 8 -->
# Slide 8: Apache & MySQL Failure Detection

## Controlled Failure Injection & Instant Detection (Stage 9.2)

### Test 1: Apache Web Server Crash
* **Injection:** `sudo systemctl stop apache2` executed on `appserver`.
* **Daemon State:** Transitioned to `inactive (dead)`. Port 80 closed.
* **Direct Plugin Check:**
  ```text
  $ /usr/local/nagios/libexec/check_http -H 172.31.39.58 -p 80
  CRITICAL - Socket timeout or connection refused to 172.31.39.58:80
  [Exit Code: 2]
  ```
* **Nagios State:** Transitioned from `OK` $\to$ `SOFT CRITICAL (1/3)` $\to$ `HARD CRITICAL (3/3)`.

---

### Test 2: MySQL Database Server Crash
* **Injection:** `sudo systemctl stop mysql` executed on `appserver`.
* **Daemon State:** Transitioned to `inactive (dead)`. Socket `172.31.39.58:3306` closed.
* **Direct Plugin Check:**
  ```text
  $ /usr/local/nagios/libexec/check_tcp -H 172.31.39.58 -p 3306
  CRITICAL - Socket timeout or connection refused to 172.31.39.58:3306
  [Exit Code: 2]
  ```
* **Nagios State:** Transitioned from `OK` $\to$ `HARD CRITICAL` within 3 attempts.

---

### Speaker Notes
> "In Stage 9.2, we subjected the live infrastructure to controlled failure injection. We stopped Apache: Nagios immediately detected the socket closure, logging exit code 2 with 'connection refused' and transitioning through SOFT to HARD Critical. We then repeated this with MySQL: the closed database socket was instantly flagged as CRITICAL. Both failure events were captured cleanly by Nagios without manual intervention."

---

<!-- SLIDE 9 -->
# Slide 9: Puppet Automated Recovery & Testing Results

## Autonomous Self-Healing & Idempotency Verification

### Autonomous Recovery Execution
* Executed Puppet Agent on `appserver` (`puppet agent -t`).
* **Apache Reconciliation:**
  ```text
  Notice: /Stage[main]/Apache/Service[apache2]/ensure: ensure changed 'stopped' to 'running'
  Notice: Applied catalog in 0.98 seconds
  ```
* **MySQL Reconciliation:**
  ```text
  Notice: /Stage[main]/Mysql/Service[mysql]/ensure: ensure changed 'stopped' to 'running'
  Notice: Applied catalog in 1.42 seconds
  ```
* **Post-Recovery Health:** Nagios verified 100% recovery; HTTP response 200 OK in 0.003s; TCP 3306 connected in 0.001s.

---

### Mathematical Proof of Idempotency: $f(f(x)) = f(x)$
```bash
$ sudo /opt/puppetlabs/bin/puppet agent -t --noop
Notice: Requesting catalog from puppet:8140 (172.31.12.154)
Notice: Catalog compiled by puppet.ec2.internal
Notice: Applied catalog in 0.45 seconds
# Result: 0 changes, 0 failures, 0 corrective actions.
```

---

### Quantitative Performance Matrix

| Metric | Baseline (OK) | Injected Failure | Post-Recovery (Puppet) | SLA Target |
| :--- | :--- | :--- | :--- | :--- |
| **Apache HTTP Port 80** | HTTP 200 (0.003s) | Refused (Exit 2) | HTTP 200 (0.003s) | $< 10.0$ s |
| **MySQL TCP Port 3306** | Open (0.001s) | Refused (Exit 2) | Open (0.001s) | $< 5.0$ s |
| **Puppet Healing Time** | Steady State | Reconciled in 0.98s (Apache) / 1.42s (MySQL) | Sub-second |
| **Catalog Dry-Run** | Clean Catalog | 0.45s Compilation | 0 Changes Applied | Absolute Stability |

---

### Speaker Notes
> "To resolve the failures, we triggered the Puppet Agent. Puppet queried the system state, identified that the daemons were stopped, and brought them back to 'running' in under 1.5 seconds. Nagios immediately registered the recovery, transitioning both services back to OK. Finally, we proved mathematical idempotency: running Puppet in dry-run noop mode compiled the full catalog in 0.45 seconds with zero changes, confirming absolute baseline stability."

---

<!-- SLIDE 10 -->
# Slide 10: Conclusion, Limitations & Future Scope

## Summary of Achievements & Enterprise Roadmap

### Summary of Achievements
* Successfully engineered a resilient, two-tier cloud architecture on AWS EC2.
* Solved real-world MySQL ASCII include precedence using declarative Puppet manifests.
* Deployed Nagios Core 4.5.9 from source with custom synthetic service definitions.
* Validated end-to-end failure detection, automated drift recovery, and catalog idempotency.

---

### Known Limitations & Honest Cloud Observations
* **Nagios Swap Usage CRITICAL:** Expected cloud virtualization observation—vanilla AWS EC2 AMIs allocate zero swap partitions (`0B / 0B = 0% free`).
* **Pull-Based Schedule:** Routine healing depends on agent run interval (default 30 min) unless triggered via CLI or event handlers.
* **Single-Region Scope:** Infrastructure operates within a single AWS Availability Zone.

---

### Future Enhancements
* **Event-Driven Self-Healing:** Implement Nagios Event Handlers to automatically trigger Puppet runs via AWS SSM upon HARD CRITICAL events.
* **GitOps & CI/CD Pipeline:** Integrate r10k or GitLab CI to automatically deploy tested Puppet manifests to the production environment.
* **Dynamic Infrastructure as Code:** Automate VPC and EC2 provisioning using Terraform.

---

### Speaker Notes
> "In conclusion, this project demonstrates an autonomous, self-healing cloud infrastructure that eliminates configuration drift and drastically reduces MTTR. We proved that combining declarative configuration management with synthetic monitoring provides both active protection and rapid recovery. In the future, this system can be integrated with Nagios Event Handlers for zero-touch event-driven healing and Terraform for GitOps provisioning. Thank you, and I look forward to your questions."
