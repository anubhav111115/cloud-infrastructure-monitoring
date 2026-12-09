# Phase 3 — Infrastructure Documentation Audit

**Scope:** Audit of documented AWS infrastructure, Nagios Core, Puppet Server, and helper scripts (based strictly on repository documentation; no live SSH or AWS inspection performed).

---

## 1. Documented Two-Node AWS VPC Topology (`infrastructure_inventory.md`, `report/cloudops_implementation_plan.md`)

### Node 1: Management Server (`puppet` / `mgmt.internal.local`)
- **Private IP:** `172.31.12.154` (Public IP documented in `cloudops_implementation_plan.md`: `MANAGEMENT_PUBLIC_IP`)
- **OS:** Ubuntu 24.04.5 LTS
- **Services:**
  - `puppetserver` (9.0.24.1, TCP `8140` inbound from Application Server)
  - `nagios` (Nagios Core 4.5.9 + Nagios Plugins 2.4.12)
  - `apache2` (TCP `80`, Nagios Web UI)
- **Documented Nagios Artifacts:**
  - Status file: `/usr/local/nagios/var/status.dat`
  - External command FIFO pipe: `/usr/local/nagios/var/rw/nagios.cmd` (`check_external_commands=1`)

### Node 2: Application Server (`appserver` / `app.internal.local`)
- **Private IP:** `172.31.39.58` (Public IP documented in `cloudops_implementation_plan.md`: `APPLICATION_PUBLIC_IP`)
- **OS:** Ubuntu 24.04.5 LTS
- **Services:**
  - `puppet-agent` (outbound to `172.31.12.154:8140`)
  - `apache2` (TCP `80`, currently serving `/var/www/html/index.html` managed by Puppet)
  - `mysql-server` (MySQL 8.0.46, bound to `172.31.39.58:3306` via `/etc/mysql/mysql.conf.d/zz-private-network.cnf`)
- **Documented Baseline Gap for CloudOps:** `node` and `npm` are not yet installed on `appserver`, Apache `proxy`/`proxy_http`/`rewrite` modules are not yet enabled, and `cloudops_db` does not yet exist on production MySQL.

## 2. Nagios Configuration in Repository (`nagios/`)

- `nagios/hosts/appserver.cfg`: Defines host `appserver` (`172.31.39.58`) with `check-host-alive`.
- `nagios/services/appserver_services.cfg`: Defines 3 active checks against `appserver`: `PING` (`check_ping`), `HTTP Web Server` (`check_http`), and `MySQL TCP Port 3306` (`check_tcp!3306`).
- `nagios/README.md` & `cloudops_implementation_plan.md` note that live Nagios `status.dat` tracks 2 hosts and 11 total services (including localhost checks on the Management Server such as Swap, Disk, Load, SSH, HTTP).

## 3. Puppet Manifests in Repository (`puppet/`)

- `puppet/manifests/site.pp`: Classifies `node 'appserver'` with `include apache` and `include mysql`.
- `puppet/modules/apache/manifests/init.pp`: Manages `apache2` package/service and `/var/www/html/index.html`. **Note:** Superseding `/var/www/html/index.html` with a CloudOps VirtualHost (`/var/www/cloudops/dist` + `/api` reverse proxy) is documented as a Phase 4/6 Puppet task.
- `puppet/modules/mysql/manifests/init.pp`: Manages `mysql-server` and enforces private IP binding (`zz-private-network.cnf`).

## 4. Existing Helper Scripts (`scripts/`)

- `scripts/nagios_status.sh`: `awk` parser reading `/usr/local/nagios/var/status.dat` for `hoststatus` and `servicestatus` blocks.
- `scripts/force_check.sh`: Writes `SCHEDULE_FORCED_SVC_CHECK;<host>;<service>;<ts>` to `/usr/local/nagios/var/rw/nagios.cmd`.
- `scripts/check_services.sh` & `scripts/server_status.sh`: Operational shell inspection scripts.
