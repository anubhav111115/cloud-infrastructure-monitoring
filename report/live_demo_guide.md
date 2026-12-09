# Live Demonstration Guide & Practical Defense Walkthrough

**Course Code:** INT333 — Advanced Configuration Management  
**Project Title:** Cloud Infrastructure Automation and Intelligent Server Monitoring System  
**Target Environment:** AWS EC2 Production Instances (`int333-management` and `int333-application`)  
**Safety Protocol:** **STRICTLY NON-DISRUPTIVE** (Read-Only Status Audits; Do NOT stop or restart services live)  

---

## Important Demonstrator Instructions
> [!IMPORTANT]
> **Do not stop or restart live services during the presentation.**  
> Disruptive failure tests were already exhaustively executed, verified, and logged in Stage 9.2. During the viva defense, demonstrate the live, healthy infrastructure using the non-intrusive commands in this guide, and walk the examiners through the existing logs in `testing/test_results.md` and `testing/failure_recovery_report.md` for failure/recovery evidence. Only perform live failure injection if explicitly directed by the examination panel.

---

## Demonstration Sequence Index

1. [Step 1: Explain the AWS Cloud Architecture](#step-1-explain-the-aws-cloud-architecture)
2. [Step 2: Connect to Management EC2 (`int333-management`)](#step-2-connect-to-management-ec2-int333-management)
3. [Step 3: Inspect & Explain Puppet Server](#step-3-inspect--explain-puppet-server)
4. [Step 4: Access & Navigate the Nagios Web Dashboard](#step-4-access--navigate-the-nagios-web-dashboard)
5. [Step 5: Inspect Nagios Core Configuration & Service Checks](#step-5-inspect-nagios-core-configuration--service-checks)
6. [Step 6: Connect to Application EC2 (`int333-application`)](#step-6-connect-to-application-ec2-int333-application)
7. [Step 7: Inspect & Explain Puppet Agent](#step-7-inspect--explain-puppet-agent)
8. [Step 8: Demonstrate the Apache Managed Website](#step-8-demonstrate-the-apache-managed-website)
9. [Step 9: Demonstrate MySQL Private Network Binding & Precedence](#step-9-demonstrate-mysql-private-network-binding--precedence)
10. [Step 10: Walkthrough of Completed Apache Failure & Recovery Test](#step-10-walkthrough-of-completed-apache-failure--recovery-test)
11. [Step 11: Walkthrough of Completed MySQL Failure & Recovery Test](#step-11-walkthrough-of-completed-mysql-failure--recovery-test)
12. [Step 12: Review Comprehensive Test Evidence & Idempotency](#step-12-review-comprehensive-test-evidence--idempotency)
13. [Step 13: Explain the Swap Usage CRITICAL Observation Honestly](#step-13-explain-the-swap-usage-critical-observation-honestly)

---

### Step 1: Explain the AWS Cloud Architecture
* **Location:** Presentation Slide 4 or Architecture Diagram in [report/architecture.md](file:///c:/Academic%20Projects/Devops%20Project/Cloud-Infrastructure-Monitoring/report/architecture.md).
* **Action:** Direct the examiners' attention to the two-tier decoupled design.
* **Explanation Script:**
  > "Respected examiners, our infrastructure consists of two Ubuntu 24.04 LTS instances deployed in an AWS Virtual Private Cloud with subnet CIDR `172.31.0.0/16`. The Management node at `172.31.12.154` hosts Puppet Server and Nagios Core. The Application node at `172.31.39.58` hosts the Puppet Agent, Apache, and MySQL. All management traffic—including Puppet mTLS catalog sync on port 8140 and Nagios ICMP, HTTP, and TCP socket checks—flows entirely over AWS private networking."

---

### Step 2: Connect to Management EC2 (`int333-management`)
* **Location:** Local Workstation (PowerShell / Terminal).
* **Command:**
  ```powershell
  ssh int333-management
  ```
* **Expected Output:**
  ```text
  Welcome to Ubuntu 24.04 LTS (GNU/Linux 6.8.0-1017-aws x86_64)
  ubuntu@puppet:~$ 
  ```
* **Explanation Script:**
  > "I am now connecting to the Management EC2 instance using our OpenSSH alias with RSA 4096-bit key authentication. Notice the hostname is `puppet` and we are logged in as the administrative user `ubuntu`."

---

### Step 3: Inspect & Explain Puppet Server
* **Location:** Management EC2 (`puppet`).
* **Command:**
  ```bash
  sudo systemctl status puppetserver --no-pager
  sudo /opt/puppetlabs/bin/puppetserver ca list --all
  ```
* **Expected Output:**
  ```text
  ● puppetserver.service - puppetserver Service
       Loaded: loaded (/usr/lib/systemd/system/puppetserver.service; enabled; preset: enabled)
       Active: active (running) since ...
  
  Signed Certificates:
      puppet.ec2.internal       (SHA256) ... alt names: ["DNS:puppet", "DNS:puppet.ec2.internal"]
      appserver.ec2.internal    (SHA256) ...
  ```
* **Explanation Script:**
  > "Here we verify that Puppet Server 9 is active and enabled on boot. We also inspect the Certificate Authority: notice that `appserver.ec2.internal` holds a valid signed certificate, establishing the mutual TLS trust boundary for compiling catalogs."

---

### Step 4: Access & Navigate the Nagios Web Dashboard
* **Location:** Local Web Browser.
* **URL:** `http://MANAGEMENT_PUBLIC_IP/nagios/` *(or current Management EC2 Public IP)*
* **Credentials:** Username: `nagiosadmin` | Password: `[Configured htpasswd Password]`
* **Navigation Path:** Click **Current Status** $\to$ **Hosts** and **Services** in the left sidebar.
* **Explanation Script:**
  > "Now opening the Nagios Core 4.5.9 web interface. This web console is served by Apache on the Management node via CGI scripts. We authenticate using HTTP Basic Auth. In the Host and Service detail view, both `localhost` and `appserver` are displayed."

---

### Step 5: Inspect Nagios Core Configuration & Service Checks
* **Location:** Management EC2 (`puppet`).
* **Command:**
  ```bash
  sudo /usr/local/nagios/bin/nagios -v /usr/local/nagios/etc/nagios.cfg
  cat /usr/local/nagios/etc/objects/appserver_services.cfg
  ```
* **Expected Output:**
  ```text
  Total Warnings: 0
  Total Errors:   0
  Things look okay - No serious problems were detected during the pre-flight check
  ```
* **Explanation Script:**
  > "Running the pre-flight syntax validator on Nagios Core confirms zero warnings and zero errors across all 11 defined services. Inspecting `appserver_services.cfg` shows our three active service checks for the application node: PING, HTTP Web Server, and MySQL TCP Port 3306."

---

### Step 6: Connect to Application EC2 (`int333-application`)
* **Location:** Local Workstation (Second Terminal Window).
* **Command:**
  ```powershell
  ssh int333-application
  ```
* **Expected Output:**
  ```text
  Welcome to Ubuntu 24.04 LTS (GNU/Linux 6.8.0-1017-aws x86_64)
  ubuntu@appserver:~$ 
  ```
* **Explanation Script:**
  > "Opening a second terminal to the Application EC2 instance. The hostname is `appserver`, operating at private IP `172.31.39.58`."

---

### Step 7: Inspect & Explain Puppet Agent
* **Location:** Application EC2 (`appserver`).
* **Command:**
  ```bash
  sudo systemctl status puppet --no-pager
  ```
* **Expected Output:**
  ```text
  ● puppet.service - Puppet agent
       Loaded: loaded (/usr/lib/systemd/system/puppet.service; enabled; preset: enabled)
       Active: active (running) since ...
  ```
* **Explanation Script:**
  > "The Puppet Agent runs as a background systemd daemon. It wakes up periodically to poll `puppet.ec2.internal:8140` and apply configuration catalogs."

---

### Step 8: Demonstrate the Apache Managed Website
* **Location:** Application EC2 (`appserver`) or Management EC2.
* **Command:**
  ```bash
  curl -sI http://172.31.39.58
  head -n 25 /var/www/html/index.html
  ```
* **Expected Output:**
  ```text
  HTTP/1.1 200 OK
  Date: ...
  Server: Apache/2.4.58 (Ubuntu)
  ...
  <!DOCTYPE html>
  <html lang="en">
  <head>
      <title>INT333 Cloud Infrastructure Monitoring</title>
  ```
* **Explanation Script:**
  > "We send an HTTP request to the internal private IP of the application server. Apache returns a clean `200 OK`. The landing page at `/var/www/html/index.html` is managed by Puppet's Apache module and displays our project metadata."

---

### Step 9: Demonstrate MySQL Private Network Binding & Precedence
* **Location:** Application EC2 (`appserver`).
* **Command:**
  ```bash
  sudo ss -tulpn | grep 3306
  cat /etc/mysql/mysql.conf.d/zz-private-network.cnf
  ls -la /etc/mysql/mysql.conf.d/
  ```
* **Expected Output:**
  ```text
  tcp   LISTEN 0  151  172.31.39.58:3306  0.0.0.0:*  users:(("mysqld",pid=6076,fd=23))
  
  [mysqld]
  bind-address = 172.31.39.58
  ```
* **Explanation Script:**
  > "Here is our solution to the MySQL configuration precedence challenge. Notice the listening socket: MySQL is bound strictly to `172.31.39.58:3306`, completely inaccessible to public internet interfaces. In `/etc/mysql/mysql.conf.d/`, our file `zz-private-network.cnf` sorts alphabetically after `mysqld.cnf`, guaranteeing that our private IP binding takes precedence, while the obsolete `99-private-network.cnf` has been purged by Puppet."

---

### Step 10: Walkthrough of Completed Apache Failure & Recovery Test
* **Location:** Workspace documentation: [testing/failure_recovery_report.md](file:///c:/Academic%20Projects/Devops%20Project/Cloud-Infrastructure-Monitoring/testing/failure_recovery_report.md).
* **Action:** Display the Apache test section of the report.
* **Explanation Script:**
  > "In Stage 9.2, we executed controlled failure testing. When `systemctl stop apache2` was executed, Nagios plugin `check_http` immediately captured:
  > `CRITICAL - Socket timeout or connection refused to 172.31.39.58:80` with Exit Code 2.
  > Over three polling attempts, Nagios logged the transition from SOFT CRITICAL to HARD CRITICAL.
  > When `puppet agent -t` was invoked, Puppet detected that the service was stopped, applied the catalog, and restarted Apache in 0.98 seconds. Subsequent Nagios checks confirmed recovery back to state 0 (OK) with a 3ms response time."

---

### Step 11: Walkthrough of Completed MySQL Failure & Recovery Test
* **Location:** Workspace documentation: [testing/failure_recovery_report.md](file:///c:/Academic%20Projects/Devops%20Project/Cloud-Infrastructure-Monitoring/testing/failure_recovery_report.md).
* **Action:** Display the MySQL test section of the report.
* **Explanation Script:**
  > "Similarly, when `systemctl stop mysql` was executed, the database socket on port 3306 closed immediately. Nagios plugin `check_tcp` failed with Exit Code 2 (CRITICAL). 
  > Invoking the Puppet Agent identified the stopped daemon and applied the catalog in 1.42 seconds, restoring MySQL to `running`. The socket resumed listening on `172.31.39.58:3306`, and Nagios confirmed full recovery with a 1ms handshake latency."

---

### Step 12: Review Comprehensive Test Evidence & Idempotency
* **Location:** Application EC2 (`appserver`).
* **Command:**
  ```bash
  sudo /opt/puppetlabs/bin/puppet agent -t --noop
  ```
* **Expected Output:**
  ```text
  Info: Using environment 'production'
  Notice: Requesting catalog from puppet:8140 (172.31.12.154)
  Notice: Catalog compiled by puppet.ec2.internal
  Info: Applying configuration version '1795081231'
  Notice: Applied catalog in 0.45 seconds
  ```
* **Explanation Script:**
  > "To prove system stability live, we execute the Puppet Agent in dry-run mode (`--noop`). The catalog compiled in 0.45 seconds and reported zero resource modifications. This mathematically proves idempotency: $f(f(x)) = f(x)$. The system is in continuous compliance."

---

### Step 13: Explain the Swap Usage CRITICAL Observation Honestly
* **Location:** Management EC2 (`puppet`) or Nagios Dashboard.
* **Command:**
  ```bash
  free -h
  cat /proc/swaps
  ```
* **Expected Output:**
  ```text
                 total        used        free      shared  buff/cache   available
  Mem:           3.8Gi       1.2Gi       1.8Gi        12Mi       1.1Gi       2.6Gi
  Swap:             0B          0B          0B
  
  Filename				Type		Size		Used		Priority
  ```
* **Explanation Script:**
  > "If we examine the Nagios dashboard, you will notice one critical alert: `Swap Usage CRITICAL: 0% free (0 MB out of 0 MB)`.
  > I want to address this honestly and technically:
  > As demonstrated by `free -h` and `/proc/swaps`, standard AWS EC2 Ubuntu AMIs do not allocate a swap partition by default (`Swap: 0B`). The default Nagios `check_swap` plugin calculates the percentage of free swap as zero divided by zero, which it evaluates as 0% free, triggering a critical alert.
  > This is an expected cloud virtualization artifact, not an operational failure or memory exhaustion, as our system has over 2.6GB of available physical RAM."

---

## Demonstration Checklist Summary

| Verification Step | Verification Target | Target Status | Confirmed |
| :--- | :--- | :--- | :---: |
| **AWS Connectivity** | OpenSSH to `puppet` & `appserver` | Connected | [x] |
| **Puppet Master** | `puppetserver.service` | Active (running) | [x] |
| **Puppet CA** | Signed cert for `appserver` | Signed (Valid) | [x] |
| **Nagios Core** | `nagios.service` & `nagios -v` | Active (0 err, 0 warn) | [x] |
| **Nagios Dashboard** | HTTP Port 80 Web UI | Accessible / Authenticated | [x] |
| **Puppet Agent** | `puppet.service` | Active (running) | [x] |
| **Apache Web** | HTTP Port 80 on `appserver` | Active (200 OK) | [x] |
| **MySQL Database** | Bound to `172.31.39.58:3306` | Active (LISTEN) | [x] |
| **Precedence File** | `zz-private-network.cnf` | Deployed & Validated | [x] |
| **Idempotency** | `puppet agent -t --noop` | 0 Changes (0.45s) | [x] |
| **Swap Anomaly** | 0B Swap Partition on AWS | Verified & Documented | [x] |
