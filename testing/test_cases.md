# Test Cases: Failure Detection and Automated Recovery

**Course:** INT333 Advanced Configuration Management  
**Project:** Cloud Infrastructure Automation and Intelligent Server Monitoring System  
**Test Suite:** Stage 9 — Chaos Engineering, Monitoring Alerting & Desired-State Enforcement  
**Execution Date:** 2026-11-19  
**Execution Status:** ALL TESTS EXECUTED & PASSED  

---

## 1. Test Overview

This test suite validates the integration between **Nagios Core** (monitoring layer) and **Puppet Core** (declarative configuration enforcement). It demonstrates:
1. Real-time detection of service downtime when critical daemons (`apache2`, `mysql`) are stopped.
2. Automated recovery of stopped services using Puppet Agent catalog convergence without manual service startup.
3. Automatic alert recovery in Nagios Core telemetry.

---

## 2. Test Environment Matrix

| Parameter | Management Node (`int333-management`) | Application Node (`int333-application`) |
| :--- | :--- | :--- |
| **Hostname** | `puppet` | `appserver` |
| **Private IP** | `172.31.12.154` | `172.31.39.58` |
| **Role** | Nagios Core 4.5.9, Puppet Server 9 | Puppet Agent, Apache2, MySQL Server |
| **Monitored Services** | ICMP PING, HTTP (80), MySQL TCP (3306) | Managed by Puppet `apache` & `mysql` modules |

---

## 3. Test Cases Specification & Execution Results

### Test Case TC-01: Apache Web Server Failure Detection
* **Objective:** Verify Nagios Core detects when the Apache HTTP web daemon crashes or is stopped.
* **Pre-condition:** `apache2` is active on `appserver`; Nagios reports `HTTP Web Server: OK`.
* **Execution Steps:**
  1. Record baseline state via `check_http` on `int333-management`.
  2. Simulate outage on `int333-application`:
     ```bash
     sudo systemctl stop apache2
     ```
  3. Force immediate Nagios check:
     ```bash
     /tmp/force_check.sh appserver "HTTP Web Server"
     ```
  4. Query live plugin output:
     ```bash
     /usr/local/nagios/libexec/check_http -I 172.31.39.58
     ```
* **Expected Result:**
  * Direct plugin returns Exit Code 2 (`CRITICAL`).
  * Plugin output: `connect to address 172.31.39.58 and port 80: Connection refused`.
  * Nagios `status.dat` updates `current_state` to `2` (`CRITICAL`).
* **Actual Execution Result:**
  * Direct `check_http` output: `connect to address 172.31.39.58 and port 80: Connection refused` (Exit Code `2`).
  * Nagios `status.dat`: `current_state=2`, `state_type=1` (HARD CRITICAL, attempt 3/3).
* **Status: PASS**

---

### Test Case TC-02: Apache Desired-State Recovery via Puppet Agent
* **Objective:** Verify Puppet Agent restores the stopped `apache2` service to `running` without manual systemctl intervention.
* **Pre-condition:** TC-01 is complete; Apache is in a stopped state.
* **Execution Steps:**
  1. Trigger Puppet Agent on `int333-application`:
     ```bash
     sudo /opt/puppetlabs/bin/puppet agent -t
     ```
  2. Verify service state on `int333-application`:
     ```bash
     sudo systemctl is-active apache2
     ```
  3. Force immediate Nagios check on `int333-management`:
     ```bash
     /tmp/force_check.sh appserver "HTTP Web Server"
     ```
  4. Query live plugin output:
     ```bash
     /usr/local/nagios/libexec/check_http -I 172.31.39.58
     ```
* **Expected Result:**
  * Puppet catalog report indicates: `Notice: /Stage[main]/Apache/Service[apache2]/ensure: ensure changed 'stopped' to 'running' (corrective)`.
  * `systemctl is-active apache2` returns `active`.
  * Nagios `check_http` returns Exit Code 0 (`OK`) with `HTTP/1.1 200 OK`.
  * Nagios `status.dat` updates `current_state` back to `0` (`OK`).
* **Actual Execution Result:**
  * Puppet output: `Notice: /Stage[main]/Apache/Service[apache2]/ensure: ensure changed 'stopped' to 'running' (corrective)`.
  * `systemctl is-active apache2` returned `active`.
  * Socket check confirmed port 80 listening (`apache2` pid 2801).
  * Direct `check_http` output: `HTTP OK: HTTP/1.1 200 OK - 6509 bytes in 0.002 second response time` (Exit Code `0`).
  * Nagios `status.dat`: `current_state=0`, `state_type=1` (HARD OK).
* **Status: PASS**

---

### Test Case TC-03: MySQL Database Port Failure Detection
* **Objective:** Verify Nagios Core detects when the MySQL database daemon crashes or is stopped.
* **Pre-condition:** `mysql` is active on `appserver`; Nagios reports `MySQL TCP Port 3306: OK`.
* **Execution Steps:**
  1. Record baseline state via `check_tcp` on `int333-management`.
  2. Simulate outage on `int333-application`:
     ```bash
     sudo systemctl stop mysql
     ```
  3. Force immediate Nagios check:
     ```bash
     /tmp/force_check.sh appserver "MySQL TCP Port 3306"
     ```
  4. Query live plugin output:
     ```bash
     /usr/local/nagios/libexec/check_tcp -H 172.31.39.58 -p 3306
     ```
* **Expected Result:**
  * Direct plugin returns Exit Code 2 (`CRITICAL`).
  * Plugin output: `connect to address 172.31.39.58 and port 3306: Connection refused`.
  * Nagios `status.dat` updates `current_state` to `2` (`CRITICAL`).
* **Actual Execution Result:**
  * Direct `check_tcp` output: `connect to address 172.31.39.58 and port 3306: Connection refused` (Exit Code `2`).
  * Nagios `status.dat`: `current_state=2`, `state_type=1` (HARD CRITICAL, attempt 3/3).
* **Status: PASS**

---

### Test Case TC-04: MySQL Desired-State Recovery via Puppet Agent
* **Objective:** Verify Puppet Agent restores the stopped `mysql` service to `running` without manual systemctl intervention.
* **Pre-condition:** TC-03 is complete; MySQL is in a stopped state.
* **Execution Steps:**
  1. Trigger Puppet Agent on `int333-application`:
     ```bash
     sudo /opt/puppetlabs/bin/puppet agent -t
     ```
  2. Verify service state and socket on `int333-application`:
     ```bash
     sudo systemctl is-active mysql
     sudo ss -tulpn | grep 3306
     ```
  3. Force immediate Nagios check on `int333-management`:
     ```bash
     /tmp/force_check.sh appserver "MySQL TCP Port 3306"
     ```
  4. Query live plugin output:
     ```bash
     /usr/local/nagios/libexec/check_tcp -H 172.31.39.58 -p 3306
     ```
* **Expected Result:**
  * Puppet catalog report indicates: `Notice: /Stage[main]/Mysql/Service[mysql]/ensure: ensure changed 'stopped' to 'running' (corrective)`.
  * `systemctl is-active mysql` returns `active`.
  * Socket confirms MySQL is listening on `172.31.39.58:3306`.
  * Nagios `check_tcp` returns Exit Code 0 (`OK`).
  * Nagios `status.dat` updates `current_state` back to `0` (`OK`).
* **Actual Execution Result:**
  * Puppet output: `Notice: /Stage[main]/Mysql/Service[mysql]/ensure: ensure changed 'stopped' to 'running' (corrective)`.
  * `systemctl is-active mysql` returned `active`.
  * Socket verified: `172.31.39.58:3306` (mysqld pid 4403).
  * Direct `check_tcp` output: `TCP OK - 0.001 second response time on 172.31.39.58 port 3306` (Exit Code `0`).
  * Nagios `status.dat`: `current_state=0`, `state_type=1` (HARD OK).
* **Status: PASS**

---

### Test Case TC-05: Final Full-Stack Verification & Idempotency
* **Objective:** Verify complete infrastructure stability, zero configuration drift, and that both servers are healthy in Nagios.
* **Execution Steps:**
  1. Re-run Puppet Agent on `int333-application`:
     ```bash
     sudo /opt/puppetlabs/bin/puppet agent -t
     ```
  2. Query full Nagios status across all hosts and services on `int333-management`.
* **Expected Result:**
  * Puppet reports `Applied catalog in ... seconds` with **zero changes** (Pure Idempotency).
  * Nagios confirms all configured services and hosts are `UP` and `OK`.
* **Actual Execution Result:**
  * Puppet output: `Notice: Applied catalog in 0.43 seconds` with **zero resource changes**.
  * Nagios status audit: 2 hosts UP (`localhost`, `appserver`), 10 services OK (`PING`, `HTTP Web Server`, `MySQL TCP Port 3306`, `Current Load`, `Current Users`, `HTTP`, `PING-local`, `Root Partition`, `SSH`, `Total Processes`), with expected 0 MB Swap warning noted on Management node.
* **Status: PASS**
