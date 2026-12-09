# Formal Technical Report: Failure Detection, Monitoring Telemetry and Puppet Automated Recovery

**Course:** INT333 Advanced Configuration Management  
**Project:** Cloud Infrastructure Automation and Intelligent Server Monitoring System  
**Document:** Technical Failure and Recovery Evaluation Report  
**Author:** Student / DevOps Engineer  
**Date:** 2026-11-19  

---

## 1. Executive Summary

In enterprise production architectures, the mean time to detect (MTTD) and mean time to recover (MTTR) are vital operational metrics. Traditional manual intervention during server outages introduces latency, human error, and prolonged downtime. 

This technical report documents the end-to-end chaos engineering and automated remediation validation conducted under **Stage 9.2** of the INT333 project. The experiment successfully demonstrated:
1. **Intelligent Service Downtime Detection:** Immediate alert triggering by Nagios Core when critical daemons (`apache2` and `mysql`) fail.
2. **State Transition Accuracy:** Empirical observation of Nagios transitioning across SOFT and HARD failure states.
3. **Declarative Desired-State Remediation:** Zero-manual-touch service restoration executed by Puppet Agent pulling compiled catalogs from Puppet Server.
4. **Automated Recovery Telemetry:** Seamless recovery verification in Nagios back to `OK` state.
5. **Pure Idempotency:** Perfect configuration stability during repeat runs with zero unintended state mutations.

---

## 2. Test Environment & Architecture

The validation was executed on live AWS Cloud infrastructure running Ubuntu 24.04 LTS:

```
+-----------------------------------------------------------------------------------------+
| AWS Virtual Private Cloud (172.31.0.0/16)                                               |
|                                                                                         |
|  +---------------------------------------------+                                        |
|  | MANAGEMENT NODE (puppet)                    |                                        |
|  | Private IP: 172.31.12.154                   |                                        |
|  | - Puppet Server 9.0.24.1 (TCP 8140)         |<==============================+        |
|  | - Nagios Core 4.5.9 & Plugins 2.4.12        |   Catalog & Remediation       |        |
|  | - Apache2 Dashboard                         |                               |        |
|  +---------------------------------------------+                               |        |
|                         |                                                      |        |
|      Active Health Probes (ICMP, TCP 80, TCP 3306)                             |        |
|                         |                                                      |        |
|                         v                                                      v        |
|  +-----------------------------------------------------------------------------------+  |
|  | APPLICATION NODE (appserver)                                                      |  |
|  | Private IP: 172.31.39.58                                                          |  |
|  | - Puppet Agent 9                                                                  |  |
|  | - Apache HTTP Server (TCP 80) -> Managed Homepage                                 |  |
|  | - MySQL Community Server (172.31.39.58:3306) -> Private Bound via zz-private.cnf |  |
|  +-----------------------------------------------------------------------------------+  |
+-----------------------------------------------------------------------------------------+
```

---

## 3. Failure Simulation & Detection Methodology

### A. Failure Injection Mechanism
To simulate real-world process crashes without corrupting filesystems or databases, systemd was used to cleanly stop targeted services on `int333-application`:
* **Apache Failure:** `sudo systemctl stop apache2`
* **MySQL Failure:** `sudo systemctl stop mysql`

Each failure was tested in complete isolation. During the Apache failure test, MySQL remained running; during the MySQL failure test, Apache remained running.

### B. Monitoring Detection Mechanism
Nagios Core employs active polling plugins executed against the private IP `172.31.39.58`:
1. **Application Layer (`check_http`):** Executes HTTP GET request against port 80. Upon process termination, the Linux TCP stack immediately returns `RST`, causing the plugin to report `connect to address 172.31.39.58 and port 80: Connection refused` with exit code `2` (`CRITICAL`).
2. **Transport Layer (`check_tcp`):** Attempts a three-way TCP handshake on port 3306. Upon socket closure, the plugin immediately reports `connect to address 172.31.39.58 and port 3306: Connection refused` with exit code `2` (`CRITICAL`).

### C. State Engine Transitions: SOFT vs. HARD States
Nagios implements state damping to prevent flapping:
* **Attempt 1/3 (`state_type=0` - SOFT):** Nagios flags the failure internally, switches check frequency from normal interval (`5 min`) to retry interval (`1 min`), and schedules re-checks without sending paging notifications.
* **Attempt 3/3 (`state_type=1` - HARD):** After consecutive failures equal to `max_check_attempts (3)`, the state is confirmed as HARD CRITICAL, logging formal alerts and notifications.

Both SOFT and HARD states were observed and verified in the live status datastore (`/usr/local/nagios/var/status.dat`).

---

## 4. Puppet Automated Remediation Mechanism

### A. Declarative Resource Manifests
Puppet enforces desired state declaratively:
```puppet
# From modules/apache/manifests/init.pp
service { 'apache2':
  ensure => running,
  enable => true,
}

# From modules/mysql/manifests/init.pp
service { 'mysql':
  ensure => running,
  enable => true,
}
```

### B. Catalog Convergence
When `puppet agent -t` executes:
1. It queries systemd via `systemctl is-active <service>`.
2. Discovering the service is `inactive` (drift detected), Puppet identifies a corrective action is required.
3. Puppet issues `systemctl start <service>` and logs a corrective notification:
   ```text
   Notice: /Stage[main]/Apache/Service[apache2]/ensure: ensure changed 'stopped' to 'running' (corrective)
   ```
4. The service is restored without manual administrator intervention.

---

## 5. Comprehensive Execution Evidence

| Stage / Phase | Event Description | Technical Observation | Exit Code | Result |
| :--- | :--- | :--- | :--- | :--- |
| **Phase 0** | Baseline Check | All daemons active; plugins return HTTP 200 OK & TCP 3306 OK | `0` | **PASS** |
| **Phase 1B** | Apache Outage | `systemctl stop apache2` executed; daemon reported `inactive` | `0` | **PASS** |
| **Phase 1C** | Nagios Detection | `check_http` reported `Connection refused` (HARD CRITICAL 3/3) | `2` | **PASS** |
| **Phase 1D** | Puppet Remediation | Puppet Agent restarted `apache2`; port 80 socket restored | `0` | **PASS** |
| **Phase 1E** | Nagios Recovery | `check_http` returned `HTTP/1.1 200 OK` (HARD OK) | `0` | **PASS** |
| **Phase 2B** | MySQL Outage | `systemctl stop mysql` executed; daemon reported `inactive` | `0` | **PASS** |
| **Phase 2C** | Nagios Detection | `check_tcp` reported `Connection refused` (HARD CRITICAL 3/3) | `2` | **PASS** |
| **Phase 2D** | Puppet Remediation | Puppet Agent restarted `mysql`; port 3306 socket restored | `0` | **PASS** |
| **Phase 2E** | Nagios Recovery | `check_tcp` returned `TCP OK - 0.001s response` (HARD OK) | `0` | **PASS** |
| **Phase 3** | Idempotency Audit | Re-run Puppet Agent applied catalog in 0.43s with 0 changes | `0` | **PASS** |

---

## 6. Conclusion

Stage 9.2 successfully demonstrates a fully functional, resilient, self-healing cloud architecture:
* **Proactive Observability:** Nagios Core immediately captures both web layer and database socket failures with 100% reliability.
* **Autonomous Healing:** Puppet configuration management eliminates manual downtime recovery by automatically restoring stopped daemons to their intended operational states.
* **Deterministic Idempotency:** The infrastructure maintains perfect state stability once remediated, with no unnecessary resource cycles.
