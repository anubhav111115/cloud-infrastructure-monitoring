# Cloud Infrastructure Automation and Intelligent Server Monitoring System

**Course:** INT333 – Advanced Configuration Management  
**Academic Degree:** B.Tech Computer Science and Engineering  
**Student Project Workspace:** `Cloud-Infrastructure-Monitoring`  

---

## 1. Project Abstract

In modern DevOps environments, maintaining consistency across heterogeneous distributed systems while ensuring high service availability is a fundamental operational challenge. Manual system provisioning, ad-hoc configuration, and delayed incident detection lead to configuration drift, security vulnerabilities, and prolonged system downtime. 

This project presents an enterprise-grade cloud automation and monitoring framework implemented on **Amazon Web Services (AWS) EC2** infrastructure. The system leverages **Puppet** for declarative configuration management, automating the end-to-end lifecycle, service state enforcement, and configuration of **Apache HTTP Server** (Web Tier) and **MySQL Database Server** (Database Tier). Simultaneous enterprise monitoring is engineered using **Nagios Core** and **Nagios Plugins**, providing real-time telemetry, host availability tracking via ICMP, application layer validation via `check_http`, and internal TCP socket monitoring via `check_tcp`. The entire cloud architecture is managed following Infrastructure-as-Code (IaC) principles with **Terraform**, strictly abiding by cloud security best practices (least privilege, private database tier isolation, and encrypted configuration delivery).

---

## 2. Problem Statement

Enterprises running cloud workloads frequently confront three critical operational bottlenecks:
1. **Configuration Drift:** When servers are manually configured or patched, configurations diverge over time, making deployments unpredictable and hard to reproduce.
2. **Service Downtime & Delayed Detection:** Without centralized real-time health checks, server failures (e.g., crashed web daemon or database process) go unnoticed until end users report outages.
3. **Security Vulnerabilities:** Databases and administrative daemons are frequently exposed to the public internet or misconfigured due to a lack of automated policy enforcement.

This project addresses these challenges by uniting declarative configuration management with automated, continuous service monitoring and secure cloud network isolation.

---

## 3. Project Objectives

- **Automate Server Provisioning & Configuration:** Eliminate manual configuration by defining idempotent Puppet manifests and modular classes for Apache HTTP Server and MySQL Server.
- **Enforce Desired State:** Ensure continuous compliance where stopped or altered critical services are automatically detected and restored to their intended operational state by Puppet agents.
- **Deploy Real-Time Health & Service Monitoring:** Implement Nagios Core on a dedicated Management node to monitor host reachability (ICMP ping), web server availability (HTTP port 80), and database port connectivity (TCP port 3306).
- **Ensure Network & Cloud Security:** Isolate database operations to private subnet communication, restrict Puppet communication (Port 8140) to authorized nodes, and protect administrative SSH access.
- **Implement Infrastructure as Code (IaC):** Provide modular Terraform configurations to document, manage, or import existing cloud resources without manual drift or duplicate cost.

---

## 4. System Architecture

The project architecture partitions operational responsibilities into three dedicated tiers across AWS EC2 instances:

```
                          +----------------------------------------------+
                          |            Administrator Laptop              |
                          |        (Windows 11 / Antigravity IDE)        |
                          +----------------------------------------------+
                                                 |
                                     SSH Key-Based Access (Port 22)
                                                 |
                                                 v
+---------------------------------------------------------------------------------------------------+
| AWS Cloud Virtual Private Cloud (VPC)                                                             |
|                                                                                                   |
|  +-------------------------------------+                                                          |
|  |       MANAGEMENT SERVER             |                                                          |
|  |  * Puppet Server (Port 8140)        |<-------------------------------+                         |
|  |  * Nagios Core & Web UI (Port 80)   |                                |                         |
|  |  * Nagios Plugins Monitoring Engine |                                |                         |
|  +-------------------------------------+                                |                         |
|                     |                                                   |                         |
|        Active Health Checks (Ping, HTTP, TCP 3306)          Puppet Catalog & Node State           |
|                     |                                                   |                         |
|                     v                                                   v                         |
|  +-------------------------------------+             +-------------------------------------+      |
|  |          WEB SERVER                 |             |          DATABASE SERVER            |      |
|  |  * Puppet Agent                     |             |  * Puppet Agent                     |      |
|  |  * Apache HTTP Server (Port 80)     |             |  * MySQL Server (Port 3306)         |      |
|  |  * Custom Managed Homepage          |             |  * Private Network Isolated         |      |
|  +-------------------------------------+             +-------------------------------------+      |
|                                                                                                   |
+---------------------------------------------------------------------------------------------------+
```

### Architectural Roles:
1. **Management Server (`mgmt.internal.local`):**
   - Central Puppet Master coordinating node catalogs and SSL certificates.
   - Nagios Core server scheduling active health checks, hosting the web-based monitoring dashboard, and aggregating alerts.
2. **Web Server (`web.internal.local`):**
   - Puppet Agent node pulling catalog configurations to maintain Apache 2 daemon state and deploy an automated index page.
   - Monitored by Nagios via `check_ping` and `check_http`.
3. **Database Server (`db.internal.local`):**
   - Puppet Agent node enforcing MySQL service state and secure local binding.
   - Monitored by Nagios via `check_ping` and internal `check_tcp` (Port 3306) without exposing the database to the public internet.

---

## 5. Technology Stack & Tool Matrix

| Layer / Capability | Technology | Role in Project |
| :--- | :--- | :--- |
| **Cloud Provider** | Amazon Web Services (AWS) | Elastic Compute Cloud (EC2) instances, VPC, Security Groups |
| **Infrastructure as Code** | HashiCorp Terraform | Infrastructure specification, resource management & state mapping |
| **Configuration Management** | Puppet Server & Agent | Declarative configuration, idempotency enforcement, module architecture |
| **Server & Service Monitoring** | Nagios Core 4.x & Plugins | Host uptime detection, network protocol checking, alert notification |
| **Operating System** | Ubuntu Linux (LTS) | Base enterprise Linux platform across cloud instances |
| **Web Service** | Apache HTTP Server (`apache2`) | Target service managed by Puppet, monitored by Nagios |
| **Database Service** | MySQL Community Server | Database daemon managed by Puppet, monitored by Nagios over TCP |
| **Development & Control** | Antigravity IDE / Git | Prompt engineering, code generation, local repository management |

---

## 6. Directory Structure

```
Cloud-Infrastructure-Monitoring/
│
├── terraform/                       # Infrastructure as Code specifications
│   ├── versions.tf                  # Required Terraform and AWS provider versions
│   ├── provider.tf                  # AWS provider credentials and region mapping
│   ├── variables.tf                 # Input variables for instances, VPC, and keys
│   ├── main.tf                      # Resource definitions and security groups
│   ├── outputs.tf                   # Public and private IP output declarations
│   └── terraform.tfvars.example     # Parameter template (safe for version control)
│
├── puppet/                          # Puppet declarative manifests and modules
│   ├── manifests/
│   │   └── site.pp                  # Main node classification manifest
│   ├── modules/
│   │   ├── apache/                  # Apache web server automation module
│   │   │   ├── manifests/
│   │   │   │   └── init.pp          # Package, service, and file resource declarations
│   │   │   └── files/
│   │   │       └── index.html       # Managed custom homepage template
│   │   └── mysql/                   # MySQL database automation module
│   │       ├── manifests/
│   │       │   └── init.pp          # Package and daemon service declarations
│   │       └── files/
│   └── README.md                    # Puppet architecture and execution documentation
│
├── nagios/                          # Nagios Core monitoring configurations
│   ├── hosts/
│   │   ├── web.cfg                  # Host definition and ping check for Web Server
│   │   └── database.cfg             # Host definition and ping check for Database Server
│   ├── services/
│   │   └── services.cfg             # HTTP (80) and MySQL TCP (3306) service checks
│   └── README.md                    # Nagios Core compilation, installation & config guide
│
├── scripts/                         # Operational helper scripts
│   ├── deploy.sh                    # Automated deployment helper
│   ├── check_services.sh            # Service verification script
│   └── server_status.sh             # Quick system telemetry snapshot
│
├── testing/                         # Validation specifications and test runs
│   ├── test_cases.md                # Detailed test scenarios and pass/fail criteria
│   └── test_results.md              # Real test execution logs (Updated after live tests)
│
├── screenshots/                     # Visual evidence (Nagios UI, Puppet runs, Web Page)
│   └── .gitkeep
│
├── report/                          # Academic documentation & viva preparation
│   ├── project_report.md            # Comprehensive formal academic report
│   └── architecture.md              # Deep-dive architectural breakdown & diagrams
│
├── infrastructure_inventory.md      # AWS discovery tracker for existing EC2 instances
├── infrastructure_inventory.example.json # Machine-readable inventory template
├── README.md                        # Master project documentation
└── .gitignore                       # Protection against committing keys, states & secrets
```

---

## 7. Implementation Roadmap

1. **Stage 1: Project Initialization & Discovery**
   - Establish local project repository structure and `.gitignore`.
   - Inspect existing AWS EC2 instances (AMI, instance types, public/private IPs, security groups).
2. **Stage 2: Infrastructure as Code (Terraform)**
   - Define provider, security group rules, and variable structures.
   - Document import procedures for existing resources without generating duplicate infrastructure.
3. **Stage 3: Management Node Setup (Puppet Server & Nagios Core)**
   - Configure hostname resolution (`/etc/hosts`) across instances.
   - Install and tune Puppet Server on the Management Server.
   - Compile and deploy Nagios Core 4.x and Nagios Plugins with Web UI.
4. **Stage 4: Puppet Modules & Agent Configuration**
   - Install Puppet Agent on Web and Database nodes; exchange and sign SSL certificates.
   - Deploy `apache` module (package, service, custom index page).
   - Deploy `mysql` module (package, service enablement, secure local binding).
   - Verify idempotent catalog runs (`puppet agent -t`).
5. **Stage 5: Intelligent Nagios Service Monitoring**
   - Configure host definitions (`web.cfg`, `database.cfg`) and service checks (`check_http`, `check_tcp`).
   - Validate Nagios configuration syntax (`nagios -v /usr/local/nagios/etc/nagios.cfg`).
   - Monitor live service statuses through the Nagios Web Interface.
6. **Stage 6: Chaos & Recovery Testing**
   - **Test 1:** Web Server Failure Detection & Recovery (`systemctl stop apache2`).
   - **Test 2:** Database Port Failure Detection & Recovery (`systemctl stop mysql`).
   - **Test 3:** Configuration Enforcement & Drift Correction via Puppet Agent.
7. **Stage 7: Academic Reporting & Presentation Preparation**
   - Finalize project report, viva Q&A, and 5-7 minute presentation deck.

---

## 8. Verification & Testing Status

| Test Identifier | Scenario | Target Node | Expected Outcome | Execution Status |
| :--- | :--- | :--- | :--- | :--- |
| **TEST-01** | Apache Failure Detection | Web Server (`appserver`) | Nagios transitions `HTTP` check to `CRITICAL` (Exit 2, Conn refused) | **PASSED (Verified)** |
| **TEST-02** | Apache Service Recovery | Web Server (`appserver`) | Puppet Agent restores service; Nagios transitions `HTTP` back to `OK` | **PASSED (Verified)** |
| **TEST-03** | MySQL Failure Detection | Database Server (`appserver`) | Nagios transitions `MySQL Port 3306` to `CRITICAL` (Exit 2, Conn refused) | **PASSED (Verified)** |
| **TEST-04** | MySQL Service Recovery | Database Server (`appserver`) | Puppet Agent restores service; Nagios transitions `MySQL` back to `OK` | **PASSED (Verified)** |
| **TEST-05** | Puppet Desired State Enforcement | Web / DB Node (`appserver`) | Stopped services are automatically restarted by Puppet Agent run | **PASSED (Verified)** |
| **TEST-06** | Catalog Idempotency Audit | Web / DB Node (`appserver`) | Re-run Puppet catalog applies in 0.43s with 0 resource changes | **PASSED (Verified)** |

---

## 9. Security & Safety Compliance

- **No Secret Exposure:** AWS access keys, secret keys, `.pem` private keys, and database root passwords are never committed to version control.
- **Network Segmentation:** MySQL daemon is configured for local and VPC management traffic only; port 3306 is not open to `0.0.0.0/0`.
- **Puppet SSL Architecture:** Master-agent communication relies on mutual TLS authentication over port 8140 with explicit certificate signing by the Master.
- **Non-Destructive Operations:** No Terraform destruction or instance termination commands are executed automatically.

---

## 10. Contributors & Academic Attribution

- **Student Author:** B.Tech Computer Science & Engineering
- **Course:** INT333 Advanced Configuration Management
- **Project Title:** Cloud Infrastructure Automation and Intelligent Server Monitoring System
