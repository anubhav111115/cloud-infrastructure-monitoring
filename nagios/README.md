# Nagios Core Monitoring Architecture

**Project:** Cloud Infrastructure Automation and Intelligent Server Monitoring System  
**Course:** INT333 Advanced Configuration Management  

---

## 1. Overview
Centralized monitoring is implemented on the **Management EC2** (`puppet` / `172.31.12.154`) using **Nagios Core 4.5.9** and **Nagios Plugins 2.4.12**. The monitoring engine executes active health checks across the private VPC network against the **Application EC2** (`appserver` / `172.31.39.58`).

---

## 2. Directory Structure in Repository
```
nagios/
├── hosts/
│   └── appserver.cfg          # Host definition & ICMP ping check for Application Server
├── services/
│   └── appserver_services.cfg # Active checks for PING, Apache HTTP, and MySQL TCP
└── README.md                  # Complete architecture, deployment & validation guide
```

---

## 3. Monitored Metrics and Logic

| Target Object | Nagios Plugin | Metric / Check Description | Parameters / Thresholds |
| :--- | :--- | :--- | :--- |
| **Host: appserver** | `check_ping` via `check-host-alive` | End-to-end host reachability and round-trip latency | `-w 3000.0,80% -c 5000.0,100% -p 5` |
| **Service: PING** | `check_ping` | Dedicated network telemetry probe | Warning: `100ms, 20% loss`<br>Critical: `500ms, 60% loss` |
| **Service: HTTP Web Server** | `check_http` | Application layer HTTP 200 OK & content payload verification on TCP 80 | Validates Apache response and managed homepage payload |
| **Service: MySQL TCP Port 3306** | `check_tcp` | TCP socket availability & connection handshake on private port 3306 | `-p 3306` (No credentials required) |

> **Security Note on Database Monitoring:** The `check_tcp` probe connects directly to TCP port 3306 on the private IP (`172.31.39.58`). This verifies that the MySQL daemon process is actively listening and responsive without requiring database user authentication or credentials in configuration files. Traffic is restricted via AWS Security Groups to the Management node.

---

## 4. Deployment & Validation Workflow on Management EC2

### Step A: File Transfer & Permissions
Configuration files are deployed to `/usr/local/nagios/etc/objects/`:
```bash
sudo cp appserver.cfg /usr/local/nagios/etc/objects/appserver.cfg
sudo cp appserver_services.cfg /usr/local/nagios/etc/objects/appserver_services.cfg
sudo chown nagios:nagios /usr/local/nagios/etc/objects/appserver*.cfg
sudo chmod 664 /usr/local/nagios/etc/objects/appserver*.cfg
```

### Step B: Registration in `nagios.cfg`
Registered without duplicates in `/usr/local/nagios/etc/nagios.cfg`:
```text
cfg_file=/usr/local/nagios/etc/objects/appserver.cfg
cfg_file=/usr/local/nagios/etc/objects/appserver_services.cfg
```

### Step C: Pre-Flight Syntax Validation
Before restarting the service, validation is executed:
```bash
sudo /usr/local/nagios/bin/nagios -v /usr/local/nagios/etc/nagios.cfg
```
*Validation Result:* **`Total Warnings: 0, Total Errors: 0`** (Pre-flight passed).

### Step D: Service Restart & Live Telemetry Verification
```bash
sudo systemctl restart nagios
sudo systemctl status nagios --no-pager
```
Live status confirmed in `/usr/local/nagios/var/status.dat`:
* Host `appserver`: State `0` (UP/OK)
* Service `HTTP Web Server`: State `0` (OK - HTTP/1.1 200 OK)
* Service `MySQL TCP Port 3306`: State `0` (OK - TCP socket connection)
* Service `PING`: State `0` (OK - 0% loss, ~1.0 ms latency)

---

## 5. Automated Testing & Telemetry Verification

During chaos and disaster recovery verification (Stage 9.2):
* **Immediate Check Injection:** Uses Nagios external command pipe `/usr/local/nagios/var/rw/nagios.cmd` to schedule instant on-demand checks (`SCHEDULE_FORCED_SVC_CHECK`) without waiting for the 5-minute polling interval.
* **Failure State Tracking:** Nagios accurately records state progressions from `SOFT CRITICAL` (attempts 1 and 2) to `HARD CRITICAL` (attempt 3 of 3), logging connection refused errors when services are stopped.
* **Remediation & Recovery:** Upon Puppet Agent catalog application, services are restored to `running`, and subsequent Nagios checks transition back to `HARD OK` with full recovery telemetry.
