# Stage 9.2 Test Results: Chaos Testing, Failure Detection, Puppet Recovery & Monitoring Audit

**Course:** INT333 Advanced Configuration Management  
**Project:** Cloud Infrastructure Automation and Intelligent Server Monitoring System  
**Test Date:** 2026-11-19 (08:34 - 09:18 UTC)  
**Execution Environment:** AWS Cloud EC2 (Ubuntu 24.04 LTS)  
**Management Node:** `puppet` (`172.31.12.154` / `MANAGEMENT_PUBLIC_IP`)  
**Application Node:** `appserver` (`172.31.39.58` / `APPLICATION_PUBLIC_IP`)  

---

## 1. Phase 0 — Baseline Verification

Prior to executing failure simulations, baseline service availability and connectivity were verified across both nodes:

| Check Target | Executing Node | Target Endpoint | Command / Tool | Actual Output | Exit Code | Result |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **Management Daemons** | `int333-management` | Local | `systemctl is-active puppetserver nagios apache2` | `active`<br>`active`<br>`active` | `0` | **PASS** |
| **Nagios Syntax** | `int333-management` | `/usr/local/nagios/etc/nagios.cfg` | `nagios -v nagios.cfg` | `Total Warnings: 0`<br>`Total Errors: 0` | `0` | **PASS** |
| **Application Daemons** | `int333-application` | Local | `systemctl is-active apache2 mysql` | `active`<br>`active` | `0` | **PASS** |
| **Puppet Agent Reach** | `int333-application` | `puppet:8140` | `puppet agent -t --noop` | `Catalog compiled by puppet.ec2.internal`<br>`Applied catalog in 0.44 seconds` | `0` | **PASS** |
| **Host Ping** | `int333-management` | `172.31.39.58:ICMP` | `check_ping -H 172.31.39.58 -w 100.0,20% -c 500.0,60% -p 3` | `PING OK - Packet loss = 0%, RTA = 0.89 ms` | `0` | **PASS** |
| **HTTP Web Server** | `int333-management` | `172.31.39.58:80` | `check_http -I 172.31.39.58` | `HTTP OK: HTTP/1.1 200 OK - 6509 bytes in 0.002 second response time` | `0` | **PASS** |
| **MySQL TCP Port** | `int333-management` | `172.31.39.58:3306` | `check_tcp -H 172.31.39.58 -p 3306` | `TCP OK - 0.001 second response time on 172.31.39.58 port 3306` | `0` | **PASS** |

---

## 2. Phase 1 — Apache Failure Detection & Puppet Recovery (TC-01 & TC-02)

### A. Controlled Failure Simulation
* **Action:** Stopped `apache2.service` on `int333-application`:
  ```bash
  sudo systemctl stop apache2
  sudo systemctl is-active apache2  # Output: inactive
  ```
* **Isolation Verification:** `mysql` daemon remained `active` and untouched.

### B. Nagios Failure Detection Telemetry
* **Direct Plugin Check (`int333-management`):**
  ```bash
  /usr/local/nagios/libexec/check_http -I 172.31.39.58
  ```
  *Actual Output:* `connect to address 172.31.39.58 and port 80: Connection refused`  
  *Exit Code:* `2` (`CRITICAL`)
* **Nagios Core State Transition:**
  * Forced Check Injected via Command Pipe: `SCHEDULE_FORCED_SVC_CHECK;appserver;HTTP Web Server;1795078031`
  * Subsequent checks transitioned service from `SOFT CRITICAL` (attempt 1/3) to **`HARD CRITICAL`** (attempt 3/3):
    ```text
    service_description=HTTP Web Server
    current_state=2
    current_attempt=3
    max_attempts=3
    state_type=1 (HARD)
    plugin_output=connect to address 172.31.39.58 and port 80: Connection refused
    ```

### C. Puppet Automated Desired-State Recovery
* **Action on `int333-application`:**
  ```bash
  sudo /opt/puppetlabs/bin/puppet agent -t
  ```
  *Actual Output:*
  ```text
  Info: Using environment 'production'
  Notice: Requesting catalog from puppet:8140 (172.31.12.154)
  Notice: Catalog compiled by puppet.ec2.internal
  Notice: /Stage[main]/Apache/Service[apache2]/ensure: ensure changed 'stopped' to 'running' (corrective)
  Notice: Applied catalog in 0.80 seconds
  ```
* **Runtime Verification on Application Node:**
  ```bash
  sudo systemctl is-active apache2  # Output: active
  sudo ss -tulpn | grep ':80'        # Output: tcp LISTEN 0 511 *:80 (apache2 pid 2801)
  ```

### D. Nagios Recovery Telemetry
* **Direct Plugin Check (`int333-management`):**
  ```bash
  /usr/local/nagios/libexec/check_http -I 172.31.39.58
  ```
  *Actual Output:* `HTTP OK: HTTP/1.1 200 OK - 6509 bytes in 0.002 second response time` (Exit Code `0`)
* **Nagios Core Service State in `status.dat`:**
  ```text
  service_description=HTTP Web Server
  current_state=0 (OK)
  current_attempt=1
  state_type=1 (HARD)
  plugin_output=HTTP OK: HTTP/1.1 200 OK - 6509 bytes in 0.002 second response time
  ```
* **Result: PASS**

---

## 3. Phase 2 — MySQL Failure Detection & Puppet Recovery (TC-03 & TC-04)

### A. Controlled Failure Simulation
* **Action:** Stopped `mysql.service` on `int333-application`:
  ```bash
  sudo systemctl stop mysql
  sudo systemctl is-active mysql  # Output: inactive
  ```
* **Isolation Verification:** `apache2` remained `active` and untouched.

### B. Nagios Failure Detection Telemetry
* **Direct Plugin Check (`int333-management`):**
  ```bash
  /usr/local/nagios/libexec/check_tcp -H 172.31.39.58 -p 3306
  ```
  *Actual Output:* `connect to address 172.31.39.58 and port 3306: Connection refused`  
  *Exit Code:* `2` (`CRITICAL`)
* **Nagios Core State Transition:**
  * Forced check injected via Command Pipe: `SCHEDULE_FORCED_SVC_CHECK;appserver;MySQL TCP Port 3306;...`
  * Attempt 1/3: `current_state=2`, `state_type=0` (SOFT CRITICAL)
  * Attempt 3/3: `current_state=2`, `state_type=1` (**HARD CRITICAL**):
    ```text
    service_description=MySQL TCP Port 3306
    current_state=2
    current_attempt=3
    max_attempts=3
    state_type=1 (HARD)
    plugin_output=connect to address 172.31.39.58 and port 3306: Connection refused
    ```

### C. Puppet Automated Desired-State Recovery
* **Action on `int333-application`:**
  ```bash
  sudo /opt/puppetlabs/bin/puppet agent -t
  ```
  *Actual Output:*
  ```text
  Info: Using environment 'production'
  Notice: Requesting catalog from puppet:8140 (172.31.12.154)
  Notice: Catalog compiled by puppet.ec2.internal
  Notice: /Stage[main]/Mysql/Service[mysql]/ensure: ensure changed 'stopped' to 'running' (corrective)
  Notice: Applied catalog in 1.84 seconds
  ```
* **Runtime Verification on Application Node:**
  ```bash
  sudo systemctl is-active mysql    # Output: active
  sudo ss -tulpn | grep 3306         # Output: tcp LISTEN 0 151 172.31.39.58:3306 (mysqld pid 4403)
  ```
  *Confirmed: MySQL bound exclusively to private IP `172.31.39.58:3306` per `zz-private-network.cnf`.*

### D. Nagios Recovery Telemetry
* **Direct Plugin Check (`int333-management`):**
  ```bash
  /usr/local/nagios/libexec/check_tcp -H 172.31.39.58 -p 3306
  ```
  *Actual Output:* `TCP OK - 0.001 second response time on 172.31.39.58 port 3306` (Exit Code `0`)
* **Nagios Core Service State in `status.dat`:**
  ```text
  service_description=MySQL TCP Port 3306
  current_state=0 (OK)
  current_attempt=1
  state_type=1 (HARD)
  plugin_output=TCP OK - 0.001 second response time on 172.31.39.58 port 3306
  ```
* **Result: PASS**

---

## 4. Phase 3 — Final Puppet Idempotency Audit & Full Monitoring Sweep

### A. Puppet Agent Idempotency Audit
* **Action on `int333-application`:**
  ```bash
  sudo /opt/puppetlabs/bin/puppet agent -t
  ```
* **Actual Output:**
  ```text
  Info: Using environment 'production'
  Notice: Requesting catalog from puppet:8140 (172.31.12.154)
  Notice: Catalog compiled by puppet.ec2.internal
  Info: Applying configuration version '1795079805'
  Notice: Applied catalog in 0.43 seconds
  ```
* **Idempotency Assessment:** **CONFIRMED**. Zero configuration changes were applied (`0 resources changed`), proving pure declarative stability.

### B. Comprehensive Nagios 11-Service Audit
Every configured host and service in `/usr/local/nagios/var/status.dat` was individually inspected:

| Host | Object Type | Service / Metric | Current State | State Type | Actual Plugin Output | Health Evaluation |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **`appserver`** | Host | Host Alive (ICMP) | `0` (UP) | HARD | `PING OK - Packet loss = 0%, RTA = 0.89 ms` | **HEALTHY** |
| **`appserver`** | Service | `HTTP Web Server` | `0` (OK) | HARD | `HTTP OK: HTTP/1.1 200 OK - 6509 bytes in 0.002s` | **HEALTHY** |
| **`appserver`** | Service | `MySQL TCP Port 3306` | `0` (OK) | HARD | `TCP OK - 0.001s response time on 172.31.39.58:3306` | **HEALTHY** |
| **`appserver`** | Service | `PING` | `0` (OK) | HARD | `PING OK - Packet loss = 0%, RTA = 0.97 ms` | **HEALTHY** |
| **`localhost`** | Host | Host Alive (ICMP) | `0` (UP) | HARD | `PING OK - Packet loss = 0%, RTA = 0.04 ms` | **HEALTHY** |
| **`localhost`** | Service | `Current Load` | `0` (OK) | HARD | `OK - load average: 0.00, 0.01, 0.01` | **HEALTHY** |
| **`localhost`** | Service | `Current Users` | `0` (OK) | HARD | `USERS OK - 0 users currently logged in` | **HEALTHY** |
| **`localhost`** | Service | `HTTP` (Dashboard) | `0` (OK) | HARD | `HTTP OK: HTTP/1.1 200 OK - 10945 bytes in 0.000s` | **HEALTHY** |
| **`localhost`** | Service | `PING` | `0` (OK) | HARD | `PING OK - Packet loss = 0%, RTA = 0.04 ms` | **HEALTHY** |
| **`localhost`** | Service | `Root Partition` | `0` (OK) | HARD | `DISK OK - free space: / 14372 MiB (76.63%)` | **HEALTHY** |
| **`localhost`** | Service | `SSH` | `0` (OK) | HARD | `SSH OK - OpenSSH_9.6p1 Ubuntu-3ubuntu13.20` | **HEALTHY** |
| **`localhost`** | Service | `Total Processes` | `0` (OK) | HARD | `PROCS OK: 77 processes with STATE = RSZDT` | **HEALTHY** |
| **`localhost`** | Service | `Swap Usage` | `2` (CRITICAL) | HARD | `SWAP CRITICAL - 0% free (0 MB out of 0 MB)` | **EXPECTED NOTE** |

> **Audit Observation on Localhost Swap:** Standard cloud EC2 Ubuntu AMIs launch with zero swap memory allocated (`swap = 0 MB`). Nagios sample `localhost.cfg` enables `check_local_swap` by default, which interprets 0 MB swap as 0% free. This is an expected cloud artifact on the Management node and does not affect application monitoring or system stability.

---

## 5. Summary Test Matrix

| Test ID | Failure Target | Nagios Failure Detection | Puppet Corrective Enforcement | Nagios Recovery Confirmation | Overall Result |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **TC-01** | Apache2 Daemon | `CRITICAL` (Exit 2, Conn Refused) | N/A | N/A | **PASS** |
| **TC-02** | Apache2 Recovery | N/A | `ensure changed 'stopped' to 'running'` | `HTTP OK: 200 OK` (Exit 0) | **PASS** |
| **TC-03** | MySQL Server | `CRITICAL` (Exit 2, Conn Refused) | N/A | N/A | **PASS** |
| **TC-04** | MySQL Recovery | N/A | `ensure changed 'stopped' to 'running'` | `TCP OK: 3306` (Exit 0) | **PASS** |
| **TC-05** | Catalog Idempotency | N/A | `Applied catalog in 0.43s` (0 changes) | All 3 App checks `OK` | **PASS** |
