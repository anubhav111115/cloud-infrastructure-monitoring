# CloudOps Control Center — Complete Architecture & Implementation Plan
## Including Enterprise Authentication, Account Management & RBAC Subsystem

**Course Code:** INT333 — Advanced Configuration Management  
**Project Extension:** Cloud Infrastructure Automation and Intelligent Server Monitoring System  
**System Module:** CloudOps Control Center (Dynamic Full-Stack Monitoring, Ops & Auth Dashboard)  
**Document Path:** `report/cloudops_implementation_plan.md`  
**Date of Specification:** November 2026  
**Status:** PHASE 1 EXTENDED — ARCHITECTURE, RBAC & AUTHENTICATION SUBSYSTEM SPECIFICATION COMPLETE  
**Execution Policy:** STRICTLY PLANNING & SPECIFICATION (NO INFRASTRUCTURE MUTATION)  

---

## Executive Summary

This comprehensive implementation plan extends the INT333 project by replacing the static Apache landing page with the **CloudOps Control Center**—a secure, multi-tenant-ready, full-stack enterprise dashboard. 

The system integrates:
1. **Frontend:** React, Tailwind CSS, React Router, Recharts, and Axios.
2. **Backend:** Node.js, Express.js REST API with modular routers, controllers, and middlewares.
3. **Database Tier:** Existing MySQL 8.0 instance on Application EC2, bound strictly to internal private IP (`172.31.39.58:3306`), featuring an 8-table authentication/RBAC schema and a 4-table infrastructure monitoring schema.
4. **Security & Auth:** Short-lived JWT access tokens (15m), secure `HttpOnly` refresh tokens (7d) with automatic token rotation and revocation, brute-force account lockout, bcrypt hashing, rate limiting, and granular Role-Based Access Control (`SUPER_ADMIN`, `ADMIN`, `VIEWER`).
5. **Observability:** Safe, read-only integration with Nagios Core 4.5.9 on Management EC2.
6. **Infrastructure as Code:** Declarative, conflict-free deployment managed by Puppet 9.

---

## 1. Existing Infrastructure Findings (Phase 1 Baseline)

Audits performed across local and remote environments confirmed steady-state baseline readiness:

### 1.1 Application Server (`int333-application` — `172.31.39.58`)
* **OS:** Ubuntu 24.04.5 LTS (Noble Numbat), Linux Kernel 6.8.0-1017-aws x86_64.
* **Runtimes:** `node` and `npm` are currently not installed (to be provisioned during implementation).
* **Apache 2.4.58:** Active on port 80. Main DocumentRoot is `/var/www/html`. Standard modules loaded; proxy and rewrite modules not yet enabled.
* **MySQL 8.0.46:** Active on `172.31.39.58:3306` (enforced via Puppet's `zz-private-network.cnf`) and `127.0.0.1:33060`. Only default system schemas (`mysql`, `information_schema`, `performance_schema`, `sys`) exist.
* **Hardware Capacity:** 15 GB disk space available (19% used); 1,037 MB RAM available. Ample headroom for Node.js backend (~60–90 MB RAM) and static React assets.

### 1.2 Management Server (`int333-management` — `172.31.12.154`)
* **OS:** Ubuntu 24.04.5 LTS (Noble Numbat).
* **Puppet Server 9.0.24.1:** Active on OpenJDK 21; JVM heap tuned to `-Xms1g -Xmx1g`.
* **Nagios Core 4.5.9:** Active; 0 errors, 0 warnings.
* **Status File:** `/usr/local/nagios/var/status.dat` (20 KB) is continuously updated with state data for 2 hosts and 11 services.
* **External Command Pipe:** `/usr/local/nagios/var/rw/nagios.cmd` (FIFO pipe active, `check_external_commands=1`).
* **Hardware Capacity:** 15 GB disk space available; 1,915 MB RAM available.

---

## 2. System Architecture & Token Lifecycle

### 2.1 Decoupled Component Topology
```
+---------------------------------------------------------------------------------------------------+
|                                      AWS VPC (172.31.0.0/16)                                      |
|                                                                                                   |
|  +----------------------------------------------------+   +------------------------------------+  |
|  |             Application EC2 (appserver)            |   |       Management EC2 (puppet)      |  |
|  |             Private IP: 172.31.39.58               |   |       Private IP: 172.31.12.154    |  |
|  |             Public IP: APPLICATION_PUBLIC_IP               |   |       Public IP: MANAGEMENT_PUBLIC_IP     |  |
|  |                                                    |   |                                    |  |
|  |  +----------------------------------------------+  |   |  +------------------------------+  |  |
|  |  | Apache HTTP Server (Port 80)                 |  |   |  | Nagios Core 4.5.9 Engine     |  |  |
|  |  |  * Static React SPA: /var/www/cloudops/dist  |  |   |  |  * 11 Monitored Services     |  |  |
|  |  |  * Reverse Proxy: /api/* -> 127.0.0.1:5000   |  |   |  |  * status.dat (Real-Time)    |  |  |
|  |  |  * FallbackResource /index.html (SPA Router) |  |   |  |  * nagios.cmd (Command FIFO) |  |  |
|  |  +----------------------------------------------+  |   |  +------------------------------+  |  |
|  |            |                           ^           |   |                 |                  |  |
|  |            | Reverse Proxy             |           |   |                 | Read-Only        |  |
|  |            v                           |           |   |                 | Internal Sync    |  |
|  |  +----------------------------------+  |           |   |                 v                  |  |
|  |  | Node.js / Express Backend (5000) |  |           |   |  +------------------------------+  |  |
|  |  |  * Auth & RBAC Middleware Engine |  |           |   |  | Status Ingestion Service     |  |  |
|  |  |  * Short-Lived JWT & Cookie Auth |  |           |   |  | (VPC Internal Network Only)  |  |  |
|  |  |  * bcrypt & Token Rotation       |  |           |   |  +------------------------------+  |  |
|  |  |  * REST Endpoints (/api/v1/*)    |  |           |   |                 ^                  |  |
|  |  |  * Managed Systemd Service       |--|-----------|---|                 |                  |  |
|  |  +----------------------------------+  |           |   +-----------------|------------------+  |
|  |            |                           |           |                     |                     |
|  |            | Local DB Queries          |           |                     | Secure Internal     |
|  |            v                           |           |                     | Polling (VPC)       |
|  |  +----------------------------------+  |           |                     |                     |
|  |  | MySQL Database Server (8.0)       |  |           +---------------------+                     |
|  |  |  * Bound: 172.31.39.58:3306       |  |                                                       |
|  |  |  * Schema: cloudops_db            |  |                                                       |
|  |  |  * Dedicated user: cloudops_user  |  |                                                       |
|  |  +----------------------------------+  |                                                       |
|  +----------------------------------------|-------------------------------------------------------+
|                                           |                                                       |
|                                           | Ingress: Port 80 (HTTP)                               |
|                                           v                                                       |
|                                [ User Browser Client ]                                            |
+---------------------------------------------------------------------------------------------------+
```

### 2.2 Dual-Token Authentication Lifecycle (Rotation & Revocation)

To eliminate cross-site scripting (XSS) token theft risks, long-lived tokens are **never** stored in browser `localStorage`. Instead, an enterprise dual-token architecture is employed:

```
[ Client Browser ]                             [ Express Backend ]                   [ MySQL: user_sessions ]
        |                                               |                                       |
        | -- 1. POST /api/v1/auth/login --------------->|                                       |
        |       (username, password)                    | -- Validate credentials & lockout     |
        |                                               | -- Generate Access Token (15m JWT)    |
        |                                               | -- Generate Refresh Token (7d crypto) |
        |                                               | -- Hash Refresh Token                 |
        |                                               | ------------------------------------->| Insert active session
        |                                               |                                       | (user_id, token_hash,
        | <--- 2. Response -----------------------------|                                       |  ip, user_agent, exp)
        |       * Body: { accessToken, user }           |                                       |
        |       * Cookie: refreshToken (HttpOnly,       |                                       |
        |                 SameSite=Strict, Path=/api)   |                                       |
        |                                               |                                       |
        | -- 3. API Request with Access Token --------->|                                       |
        |       Header: Authorization: Bearer <token>   | -- Verify JWT signature & permissions |
        | <--- Returns Protected Data ------------------|                                       |
        |                                               |                                       |
        | -- 4. Access Token Expires (15m) ------------>|                                       |
        |       Client receives 401 Token Expired       |                                       |
        |                                               |                                       |
        | -- 5. POST /api/v1/auth/refresh ------------->|                                       |
        |       (Transmits HttpOnly refreshToken)       | -- Lookup session in DB ------------->| Check revocation
        |                                               |    (Match token_hash & active=1)      | & expiration
        |                                               |                                       |
        |                                               | -- ROTATION: Revoke old token ------->| Mark old active=0
        |                                               | -- Issue new Refresh Token ---------->| Insert new session
        |                                               | -- Issue new Access Token (15m)       |
        | <--- 6. Return new Access Token & Cookie -----|                                       |
        |                                               |                                       |
        | -- 7. POST /api/v1/auth/logout -------------->|                                       |
        | <--- Clear Cookie & Revoke in DB -------------| ------------------------------------->| Mark session revoked
```

---

## 3. Role-Based Access Control (RBAC) Specification

### 3.1 Role Hierarchy & Capabilities

```
+-----------------------------------------------------------------------------------+
|                               SUPER_ADMIN                                         |
|  * Unrestricted access to entire system                                           |
|  * Create, edit, activate, deactivate, or delete ADMIN and VIEWER accounts        |
|  * Execute Initial Setup Wizard and designate other administrators                |
|  * View complete system audit logs, active sessions, and security history         |
|  * Trigger manual Nagios forced checks, Puppet catalog runs, and resolve incidents|
+-----------------------------------------------------------------------------------+
                                         |
                                         v
+-----------------------------------------------------------------------------------+
|                                   ADMIN                                           |
|  * Manage VIEWER accounts (Create, update, activate, deactivate)                  |
|  * CANNOT create, modify, promote, or delete SUPER_ADMIN accounts (No Escalation)  |
|  * View monitoring dashboards, server inventory, and service health               |
|  * Acknowledge and resolve incidents; trigger forced checks on monitored services |
|  * View audit logs (filtered to non-superadmin activity)                          |
+-----------------------------------------------------------------------------------+
                                         |
                                         v
+-----------------------------------------------------------------------------------+
|                                  VIEWER                                           |
|  * Read-only access to Dashboards, Server Inventory, and Monitored Services       |
|  * Read-only access to Incident history and telemetry graphs (Recharts)           |
|  * CANNOT execute forced checks, trigger Puppet runs, or resolve incidents        |
|  * CANNOT view or access user management, audit logs, or system settings          |
+-----------------------------------------------------------------------------------+
```

### 3.2 Granular Permissions Matrix

| Functional Capability | System Permission Key | `SUPER_ADMIN` | `ADMIN` | `VIEWER` |
| :--- | :--- | :---: | :---: | :---: |
| **View Dashboard & Telemetry** | `dashboard:read` | Yes | Yes | Yes |
| **View Servers & Services** | `infrastructure:read` | Yes | Yes | Yes |
| **Trigger Forced Service Checks** | `infrastructure:check` | Yes | Yes | No |
| **Trigger Puppet Remediation Run** | `infrastructure:remediate` | Yes | Yes | No |
| **View Incidents & Post-Mortems** | `incidents:read` | Yes | Yes | Yes |
| **Acknowledge & Resolve Incidents**| `incidents:write` | Yes | Yes | No |
| **View Audit & Security Logs** | `audit:read` | Yes | Yes (Filtered) | No |
| **View User Management Directory**| `users:read` | Yes | Yes (Viewers/Admins) | No |
| **Create / Modify Viewer Accounts**| `users:manage_viewer` | Yes | Yes | No |
| **Create / Modify Admin Accounts** | `users:manage_admin` | Yes | No | No |
| **Create / Modify Super Admin** | `users:manage_super` | Yes | No | No |
| **Revoke Active User Sessions** | `sessions:revoke` | Yes (Any User) | Yes (Viewers) | Self Only |
| **Configure System Settings** | `settings:write` | Yes | No | No |

---

## 4. Complete Database Schema Proposal (`cloudops_db`)

The relational schema is partitioned into two functional domains:
* **Domain A: Authentication, RBAC, Sessions & Audit (8 Tables)**
* **Domain B: Infrastructure, Services, Incidents & Telemetry (4 Tables)**

```sql
-- =============================================================================
-- CloudOps Control Center - Unified Relational Schema
-- Database: cloudops_db (MySQL 8.0 / InnoDB / utf8mb4)
-- =============================================================================

CREATE DATABASE IF NOT EXISTS cloudops_db
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE cloudops_db;

-- =============================================================================
-- DOMAIN A: AUTHENTICATION, RBAC, SESSIONS & AUDIT TABLES
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Table: roles
-- Purpose: System roles (SUPER_ADMIN, ADMIN, VIEWER).
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS roles (
    id TINYINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    name VARCHAR(30) NOT NULL UNIQUE,          -- 'SUPER_ADMIN', 'ADMIN', 'VIEWER'
    display_name VARCHAR(50) NOT NULL,
    description VARCHAR(255) NULL,
    is_system_role BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB;

-- -----------------------------------------------------------------------------
-- 2. Table: permissions
-- Purpose: Granular permissions for backend route gates.
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS permissions (
    id SMALLINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    name VARCHAR(60) NOT NULL UNIQUE,          -- e.g., 'infrastructure:remediate'
    category VARCHAR(50) NOT NULL,             -- 'infrastructure', 'users', 'incidents'
    description VARCHAR(255) NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;

-- -----------------------------------------------------------------------------
-- 3. Table: role_permissions
-- Purpose: Many-to-many join mapping roles to permissions.
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS role_permissions (
    role_id TINYINT UNSIGNED NOT NULL,
    permission_id SMALLINT UNSIGNED NOT NULL,
    PRIMARY KEY (role_id, permission_id),
    FOREIGN KEY (role_id) REFERENCES roles(id) ON DELETE CASCADE,
    FOREIGN KEY (permission_id) REFERENCES permissions(id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- -----------------------------------------------------------------------------
-- 4. Table: admin_users
-- Purpose: Account identities, credentials, security flags, and lockout timers.
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS admin_users (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    username VARCHAR(50) NOT NULL UNIQUE,
    email VARCHAR(100) NOT NULL UNIQUE,
    password_hash VARCHAR(255) NOT NULL,
    full_name VARCHAR(100) NOT NULL,
    role_id TINYINT UNSIGNED NOT NULL,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    is_email_verified BOOLEAN NOT NULL DEFAULT FALSE,
    failed_login_attempts TINYINT UNSIGNED NOT NULL DEFAULT 0,
    locked_until TIMESTAMP NULL DEFAULT NULL,
    password_changed_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    last_login_at TIMESTAMP NULL DEFAULT NULL,
    last_login_ip VARCHAR(45) NULL,
    created_by_user_id INT UNSIGNED NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    FOREIGN KEY (role_id) REFERENCES roles(id),
    FOREIGN KEY (created_by_user_id) REFERENCES admin_users(id) ON DELETE SET NULL,
    INDEX idx_user_role (role_id),
    INDEX idx_user_active (is_active),
    INDEX idx_user_locked (locked_until)
) ENGINE=InnoDB;

-- -----------------------------------------------------------------------------
-- 5. Table: user_sessions
-- Purpose: Refresh token tracking, device fingerprinting, and session revocation.
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS user_sessions (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    user_id INT UNSIGNED NOT NULL,
    refresh_token_hash VARCHAR(64) NOT NULL UNIQUE, -- SHA-256 hash of refresh token
    ip_address VARCHAR(45) NOT NULL,
    user_agent VARCHAR(255) NOT NULL,
    device_type VARCHAR(50) NULL DEFAULT 'Desktop',
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    revoked_reason VARCHAR(100) NULL,               -- 'USER_LOGOUT', 'TOKEN_ROTATION', 'ALL_DEVICES_LOGOUT'
    expires_at TIMESTAMP NOT NULL,
    last_used_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES admin_users(id) ON DELETE CASCADE,
    INDEX idx_session_user (user_id, is_active),
    INDEX idx_session_expiry (expires_at)
) ENGINE=InnoDB;

-- -----------------------------------------------------------------------------
-- 6. Table: password_reset_tokens
-- Purpose: Secure single-use tokens for forgot-password workflows.
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS password_reset_tokens (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    user_id INT UNSIGNED NOT NULL,
    token_hash VARCHAR(64) NOT NULL UNIQUE,         -- SHA-256 hash of reset token
    expires_at TIMESTAMP NOT NULL,
    is_used BOOLEAN NOT NULL DEFAULT FALSE,
    requested_ip VARCHAR(45) NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES admin_users(id) ON DELETE CASCADE,
    INDEX idx_reset_token (token_hash, is_used)
) ENGINE=InnoDB;

-- -----------------------------------------------------------------------------
-- 7. Table: login_attempts
-- Purpose: IP-based & username-based brute-force tracking and audit records.
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS login_attempts (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    username VARCHAR(100) NOT NULL,
    ip_address VARCHAR(45) NOT NULL,
    user_agent VARCHAR(255) NULL,
    is_success BOOLEAN NOT NULL DEFAULT FALSE,
    failure_reason VARCHAR(100) NULL,               -- 'INVALID_CREDENTIALS', 'ACCOUNT_LOCKED', 'ACCOUNT_INACTIVE'
    attempted_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_attempt_ip (ip_address, attempted_at),
    INDEX idx_attempt_user (username, attempted_at)
) ENGINE=InnoDB;

-- -----------------------------------------------------------------------------
-- 8. Table: activity_logs
-- Purpose: Tamper-evident audit log of all administrative actions.
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS activity_logs (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    user_id INT UNSIGNED NULL,                     -- NULL if automated system task
    action_type VARCHAR(60) NOT NULL,              -- e.g., 'USER_CREATED', 'ROLE_CHANGED', 'SERVICE_RESTARTED'
    target_resource VARCHAR(100) NULL,             -- e.g., 'admin_users:4', 'service:HTTP'
    description TEXT NOT NULL,
    ip_address VARCHAR(45) NULL,
    user_agent VARCHAR(255) NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES admin_users(id) ON DELETE SET NULL,
    INDEX idx_log_action (action_type),
    INDEX idx_log_user (user_id),
    INDEX idx_log_created (created_at)
) ENGINE=InnoDB;

-- =============================================================================
-- DOMAIN B: INFRASTRUCTURE, SERVICES, INCIDENTS & SNAPSHOTS TABLES
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 9. Table: servers
-- Purpose: Managed infrastructure nodes (puppet, appserver).
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS servers (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    hostname VARCHAR(100) NOT NULL UNIQUE,
    fqdn VARCHAR(150) NOT NULL UNIQUE,
    role VARCHAR(50) NOT NULL,
    private_ip VARCHAR(45) NOT NULL,
    public_ip VARCHAR(45) NULL,
    os_distribution VARCHAR(100) NOT NULL DEFAULT 'Ubuntu 24.04 LTS',
    status ENUM('UP', 'DOWN', 'UNREACHABLE') NOT NULL DEFAULT 'UP',
    last_ping_rtt_ms DECIMAL(8, 3) NULL,
    cpu_cores TINYINT UNSIGNED NOT NULL DEFAULT 1,
    total_ram_mb INT UNSIGNED NOT NULL,
    total_disk_gb INT UNSIGNED NOT NULL,
    puppet_managed BOOLEAN NOT NULL DEFAULT TRUE,
    last_seen_at TIMESTAMP NULL DEFAULT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    INDEX idx_server_status (status)
) ENGINE=InnoDB;

-- -----------------------------------------------------------------------------
-- 10. Table: monitored_services
-- Purpose: Tracks the 11 Nagios services and their operational states.
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS monitored_services (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    server_id INT UNSIGNED NOT NULL,
    service_name VARCHAR(100) NOT NULL,
    check_command VARCHAR(150) NOT NULL,
    current_state ENUM('OK', 'WARNING', 'CRITICAL', 'UNKNOWN') NOT NULL DEFAULT 'OK',
    state_type ENUM('SOFT', 'HARD') NOT NULL DEFAULT 'HARD',
    current_attempt TINYINT UNSIGNED NOT NULL DEFAULT 1,
    max_attempts TINYINT UNSIGNED NOT NULL DEFAULT 3,
    status_output VARCHAR(255) NULL,
    latency_seconds DECIMAL(8, 6) NULL,
    is_active_monitoring BOOLEAN NOT NULL DEFAULT TRUE,
    last_check_time TIMESTAMP NULL DEFAULT NULL,
    last_state_change TIMESTAMP NULL DEFAULT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    UNIQUE KEY uq_server_service (server_id, service_name),
    FOREIGN KEY (server_id) REFERENCES servers(id) ON DELETE CASCADE,
    INDEX idx_service_state (current_state)
) ENGINE=InnoDB;

-- -----------------------------------------------------------------------------
-- 11. Table: incidents
-- Purpose: Tracks outages, severity, root cause, and recovery milestones.
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS incidents (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    service_id INT UNSIGNED NOT NULL,
    incident_code VARCHAR(50) NOT NULL UNIQUE,
    title VARCHAR(200) NOT NULL,
    severity ENUM('P1_CRITICAL', 'P2_HIGH', 'P3_MEDIUM', 'P4_LOW') NOT NULL DEFAULT 'P2_HIGH',
    status ENUM('OPEN', 'INVESTIGATING', 'REMEDIATING', 'RESOLVED') NOT NULL DEFAULT 'OPEN',
    detected_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    resolved_at TIMESTAMP NULL DEFAULT NULL,
    downtime_seconds INT UNSIGNED NULL DEFAULT 0,
    root_cause TEXT NULL,
    remediation_notes TEXT NULL,
    resolved_by_user_id INT UNSIGNED NULL,
    FOREIGN KEY (service_id) REFERENCES monitored_services(id) ON DELETE CASCADE,
    FOREIGN KEY (resolved_by_user_id) REFERENCES admin_users(id) ON DELETE SET NULL,
    INDEX idx_incident_status (status),
    INDEX idx_incident_severity (severity)
) ENGINE=InnoDB;

-- -----------------------------------------------------------------------------
-- 12. Table: monitoring_snapshots
-- Purpose: Time-series telemetry points for Recharts metric visualizations.
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS monitoring_snapshots (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    service_id INT UNSIGNED NOT NULL,
    recorded_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    state ENUM('OK', 'WARNING', 'CRITICAL', 'UNKNOWN') NOT NULL,
    response_time_ms DECIMAL(8, 3) NOT NULL,
    packet_loss_percent DECIMAL(5, 2) NULL DEFAULT 0.00,
    FOREIGN KEY (service_id) REFERENCES monitored_services(id) ON DELETE CASCADE,
    INDEX idx_service_snapshot (service_id, recorded_at),
    INDEX idx_snapshot_recorded (recorded_at)
) ENGINE=InnoDB;
```

---

## 5. Security & Authentication Engineering Rules

### 5.1 Password Policy & Cryptography
* **Hashing Standard:** All user passwords hashed using `bcryptjs` with a cost factor of **12 salt rounds**.
* **Password Complexity Rules:**
  * Minimum 10 characters length.
  * At least 1 uppercase letter (`[A-Z]`).
  * At least 1 lowercase letter (`[a-z]`).
  * At least 1 numeric digit (`[0-9]`).
  * At least 1 special character (`[!@#$%^&*()_+\-=\[\]{};':"\\|,.<>\/?]`).
* **Validation:** Enforced via backend validator middleware and interactive frontend strength meter.

### 5.2 Account Lockout Mechanism (Brute-Force Defense)
* Each failed login attempt increments `failed_login_attempts` in `admin_users` and logs to `login_attempts`.
* If failed attempts reach **5 consecutive failures**:
  * `locked_until` is set to `CURRENT_TIMESTAMP + INTERVAL 15 MINUTE`.
  * The login endpoint returns `HTTP 423 Locked` with remaining lockout time.
* Successful login resets `failed_login_attempts = 0` and clears `locked_until`.

### 5.3 Initial Super Admin Setup (One-Time Setup Gate)
To prevent unauthorized public administrative registration:
1. The route `GET /api/v1/auth/setup-status` checks if any `SUPER_ADMIN` user exists in `admin_users`.
2. If `count == 0`:
   * Setup wizard is accessible at `/setup` on the frontend.
   * `POST /api/v1/auth/setup` creates the initial Super Admin account.
   * If configured in `.env`, a pre-shared `SETUP_SECRET` token is required to execute the setup request.
3. If `count > 0`:
   * The setup endpoint permanently closes, returning `HTTP 403 Forbidden: System already initialized`.
   * All subsequent account creation must occur through authenticated admin routes.

### 5.4 Privilege Escalation Prevention
* `ADMIN` users can create or modify `VIEWER` and `ADMIN` users.
* An `ADMIN` cannot assign the `SUPER_ADMIN` role or modify/deactivate `SUPER_ADMIN` accounts.
* Users cannot modify their own role or deactivate their own account.
* Backend authorization middleware queries the database session directly to verify permissions, ignoring client-side role claims.

### 5.5 Session Tracking & "Logout from All Devices"
* Each login creates an entry in `user_sessions` with a SHA-256 hash of the generated refresh token.
* "Logout from All Devices" executes:
  ```sql
  UPDATE user_sessions SET is_active = FALSE, revoked_reason = 'ALL_DEVICES_LOGOUT' 
  WHERE user_id = ? AND is_active = TRUE;
  ```
* All existing refresh tokens become instantly invalid, forcing all devices to re-authenticate.

---

## 6. Account Management UI Specification (10 Views)

The React frontend features an enterprise hybrid layout (dark navy sidebar `#0f172a`, clean neutral content background `#f8fafc`, and muted blue/teal accents `#0284c7`, `#0d9488`).

```
+---------------------------------------------------------------------------------------------------+
|  CLOUDOPS CONTROL CENTER                                                   Admin (Super Admin) v  |
+-------------------+-------------------------------------------------------------------------------+
|  NAVIGATION       |  PAGE CONTENT AREA                                                            |
|                   |                                                                               |
|  [x] Dashboard    |  [ Executive Stat Cards: Servers (2 UP) | Services (10 OK / 1 CRIT) ]         |
|  [ ] Servers      |                                                                               |
|  [ ] Services     |  [ Real-Time Recharts Telemetry Line Graph: RTT & Response Latencies ]       |
|  [ ] Incidents    |                                                                               |
|  ---------------- |  [ Monitored Services Grid ]       [ Open Incidents (0 Active) ]              |
|  ADMINISTRATION   |  * HTTP Web Server   - OK (3ms)     * Apache Crash Recovered (Stage 9.2)      |
|  [ ] Users        |  * MySQL TCP 3306    - OK (1ms)     * MySQL Crash Recovered (Stage 9.2)       |
|  [ ] Roles/Perms  |  * PING              - OK (0.4ms)                                             |
|  [ ] Sessions     |  * Localhost Swap    - CRITICAL (Expected 0MB AMI Artifact)                   |
|  [ ] Audit Logs   |                                                                               |
|  [ ] Security     |                                                                               |
+-------------------+-------------------------------------------------------------------------------+
```

### Page Inventory & Route Access Matrix

| Page Name | React Route | Access Level | UI Components & Key Features |
| :--- | :--- | :--- | :--- |
| **1. Login Page** | `/login` | Public | Username/password form, rate-limiting alert, link to forgot password, redirect to `/dashboard`. |
| **2. Initial Setup Wizard** | `/setup` | Setup Only | Active only if 0 superadmins exist. Creates root `SUPER_ADMIN` credentials. |
| **3. Forgot Password Page**| `/forgot-password` | Public | Email input, anti-enumeration timing delay, dispatches reset token link. |
| **4. Reset Password Page** | `/reset-password/:token`| Public (Token Gate)| Password strength meter, token validation, updates password hash. |
| **5. User Profile Page** | `/profile` | Authenticated | View identity, email, assigned role, last login timestamp, last IP. |
| **6. Change Password Page**| `/profile/security`| Authenticated | Form with current password verification, new password strength meter. |
| **7. User Management** | `/settings/users` | Admin+ | User directory table, Create User modal, Role selector, Activate/Deactivate toggle. |
| **8. Roles & Permissions**| `/settings/roles` | Super Admin | Visual matrix of roles vs permissions, permission descriptions. |
| **9. Active Sessions** | `/profile/sessions`| Authenticated | Active devices table (IP, User Agent, Last Active), Revoke Session button, "Logout All Devices" button. |
| **10. Audit & Security** | `/settings/audit-logs`| Admin+ | Paginated audit log table (filter by action, user, date range), Login attempts history. |

---

## 7. Complete REST API Endpoint Specification

All endpoints are prefixed with `/api/v1`.

### 7.1 Authentication & Password Management (`/api/v1/auth`)
* `GET /setup-status`: Returns `{ isInitialized: boolean }`.
* `POST /setup`: One-time setup endpoint to create initial `SUPER_ADMIN`.
* `POST /login`: Validates credentials, checks account lockout, logs attempt, returns Access Token & sets HttpOnly Refresh Cookie.
* `POST /logout`: Revokes active refresh token in `user_sessions`, clears cookie.
* `POST /logout-all`: Revokes all active sessions for the authenticated user.
* `POST /refresh`: Validates refresh token cookie, rotates token, returns new Access Token.
* `POST /forgot-password`: Generates secure password reset token (1-hour expiry).
* `POST /reset-password`: Validates reset token and sets new password.
* `GET /me`: Returns authenticated user profile, permissions, and session info.
* `PUT /change-password`: Verifies current password and updates to new password hash.

### 7.2 User & Account Management (`/api/v1/users`)
* `GET /`: Lists all users (Protected: `users:read`). Filtered by caller role.
* `GET /:id`: Retrieves single user profile details.
* `POST /`: Creates new user account with designated role (Protected: `users:manage_viewer` or `users:manage_admin`).
* `PUT /:id`: Updates user details (full name, email, role).
* `PATCH /:id/status`: Toggles `is_active` (activate / deactivate account).
* `POST /:id/unlock`: Manually clears failed login counter and lockout timer.
* `DELETE /:id`: Soft deletes or deletes user (Protected: `SUPER_ADMIN` only; cannot delete self).

### 7.3 Roles, Permissions & Sessions (`/api/v1/roles`, `/api/v1/sessions`)
* `GET /roles`: Lists system roles and their assigned permission lists.
* `GET /permissions`: Lists all system permissions grouped by category.
* `GET /sessions`: Lists active sessions for current user (or all users if `SUPER_ADMIN`).
* `DELETE /sessions/:id`: Revokes a specific session by ID.

### 7.4 System Observability & Infrastructure (`/api/v1/servers`, `/api/v1/services`, `/api/v1/incidents`)
* `GET /servers`: Lists managed servers (`puppet`, `appserver`) with operational state.
* `GET /services`: Lists the 11 monitored Nagios services with latency, state, and check attempts.
* `POST /services/:id/force-check`: Triggers immediate forced check via `nagios.cmd` (Protected: `infrastructure:check`).
* `GET /incidents`: Lists incidents with filter by status (`OPEN`, `RESOLVED`).
* `PUT /incidents/:id/resolve`: Marks incident resolved with operator notes.
* `GET /metrics/snapshots`: Returns time-series telemetry data for Recharts.
* `GET /logs`: Returns paginated activity audit logs (Protected: `audit:read`).

---

## 8. Frontend & Backend Folder Architecture

```text
Cloud-Infrastructure-Monitoring/
├── frontend/                               # React Single Page Application (Vite)
│   ├── public/
│   │   └── favicon.ico
│   ├── src/
│   │   ├── components/
│   │   │   ├── common/                     # Button, Input, Modal, Table, Badge, Spinner
│   │   │   ├── layout/                     # Sidebar (Dark Navy), Navbar, Header, Footer
│   │   │   ├── auth/                       # ProtectedRoute, RoleGate, PasswordStrengthMeter
│   │   │   ├── dashboard/                  # StatCards, SystemStatusWidget, MetricCharts
│   │   │   ├── users/                      # UserTable, CreateUserModal, EditUserModal
│   │   │   └── services/                   # ServiceGrid, ServiceStatusBadge, ForceCheckButton
│   │   ├── context/
│   │   │   └── AuthContext.jsx             # User state, token refresh timer, login/logout actions
│   │   ├── hooks/
│   │   │   ├── useAuth.js                  # Auth state consumer hook
│   │   │   ├── usePolling.js               # Auto-refresh telemetry hook
│   │   │   └── usePermissions.js           # RBAC permission checker hook
│   │   ├── pages/
│   │   │   ├── Login.jsx                   # View 1: Sign-in screen
│   │   │   ├── Setup.jsx                   # View 2: Initial Super Admin Setup
│   │   │   ├── ForgotPassword.jsx          # View 3: Reset request
│   │   │   ├── ResetPassword.jsx           # View 4: Token-based password set
│   │   │   ├── Profile.jsx                 # View 5: User details
│   │   │   ├── ChangePassword.jsx          # View 6: Update password
│   │   │   ├── UserManagement.jsx          # View 7: User administration
│   │   │   ├── RolesPermissions.jsx        # View 8: RBAC matrix
│   │   │   ├── ActiveSessions.jsx          # View 9: Device & token revocation
│   │   │   ├── AuditLogs.jsx               # View 10: Security audit trail
│   │   │   ├── Dashboard.jsx               # Main operations console
│   │   │   ├── Servers.jsx                 # Node details
│   │   │   ├── Services.jsx                # 11 Nagios services view
│   │   │   └── Incidents.jsx               # Incident tracker
│   │   ├── services/
│   │   │   ├── api.js                      # Axios instance with interceptors (JWT refresh)
│   │   │   ├── authService.js
│   │   │   ├── userService.js
│   │   │   └── monitoringService.js
│   │   ├── App.jsx                         # React Router with ProtectedRoute wrappers
│   │   ├── index.css                       # Tailwind directives
│   │   └── main.jsx
│   ├── package.json
│   ├── tailwind.config.js                  # Enterprise navy/teal theme palette
│   └── vite.config.js
│
├── backend/                                # Node.js / Express.js REST API
│   ├── src/
│   │   ├── config/
│   │   │   ├── db.js                       # mysql2/promise connection pool
│   │   │   └── constants.js                # Roles, Permissions, Lockout thresholds
│   │   ├── middleware/
│   │   │   ├── authMiddleware.js           # requireAuth (JWT verify)
│   │   │   ├── rbacMiddleware.js           # requireRole & requirePermission gates
│   │   │   ├── rateLimitMiddleware.js      # express-rate-limit configurations
│   │   │   ├── validationMiddleware.js     # Zod/Joi request schema validators
│   │   │   └── errorMiddleware.js          # Central error & audit handler
│   │   ├── controllers/
│   │   │   ├── authController.js           # Login, logout, refresh, setup, reset
│   │   │   ├── userController.js           # CRUD operations for users
│   │   │   ├── sessionController.js        # Active session tracking & revocation
│   │   │   ├── roleController.js           # Role & permission queries
│   │   │   ├── monitoringController.js     # Servers, services & Nagios data
│   │   │   └── incidentController.js       # Incident management
│   │   ├── routes/
│   │   │   ├── authRoutes.js
│   │   │   ├── userRoutes.js
│   │   │   ├── sessionRoutes.js
│   │   │   ├── roleRoutes.js
│   │   │   └── monitoringRoutes.js
│   │   ├── services/
│   │   │   ├── nagiosParser.js             # Parses status.dat / JSON feed
│   │   │   ├── auditService.js             # Records immutable activity_logs
│   │   │   └── tokenService.js             # Issues JWTs & computes crypto hashes
│   │   └── server.js                       # App bootstrap, CORS, cookie-parser
│   ├── .env.example
│   └── package.json
│
├── database/                               # Database Schemas & Migrations
│   ├── schema.sql                          # Complete 12-table DDL script
│   └── seed.sql                            # Seed script (Roles, Permissions)
│
├── puppet/                                 # Declarative Puppet Modules
├── nagios/                                 # Nagios Object Definitions
└── report/                                 # Architecture & Planning Documentation
```

---

## 9. Puppet Compatibility & Declarative Deployment

### 9.1 Conflict Resolution with Existing Manifest
* **Existing Resource:** `puppet/modules/apache/manifests/init.pp` manages `/var/www/html/index.html`.
* **Resolution:**
  1. The React production distribution will be deployed to `/var/www/cloudops/dist/`.
  2. Puppet manages a dedicated Apache VirtualHost (`cloudops.conf`) enabling:
     * `DocumentRoot /var/www/cloudops/dist`
     * `FallbackResource /index.html` (Supports HTML5 pushState routing for all 10 auth & dashboard pages).
     * `ProxyPass /api http://127.0.0.1:5000/api`
     * `ProxyPassReverse /api http://127.0.0.1:5000/api`
  3. Puppet ensures Apache modules `proxy`, `proxy_http`, and `rewrite` are enabled.
  4. The legacy `/var/www/html/index.html` file resource is cleanly superseded.

---

## 10. Phased Implementation Roadmap

```
Phase 1: Architecture, RBAC & Auth Specification (COMPLETED)
   ├── Full-stack topology, Dual-Token lifecycle, RBAC matrix
   ├── 12-Table unified relational MySQL schema
   └── 10-view Account Management UI specification
         │
         v
Phase 2: Local Application Engineering & Mock Verification
   ├── Author React frontend (all 10 auth pages, dashboard, Recharts)
   ├── Author Express backend (Auth router, RBAC middleware, token rotation)
   └── Verify end-to-end authentication, lockout, and routing locally
         │
         v
Phase 3: Database Provisioning & Application Server Deployment
   ├── Execute schema.sql on Application EC2 MySQL (create cloudops_db)
   ├── Install Node.js v20 LTS on Application EC2
   ├── Deploy Express backend to /opt/cloudops/backend/
   └── Configure systemd daemon (cloudops-backend.service)
         │
         v
Phase 4: Apache Reverse Proxy & React Production Deployment
   ├── Enable Apache proxy, proxy_http, and rewrite modules
   ├── Deploy Puppet-managed VirtualHost configuration
   └── Deploy production React build to /var/www/cloudops/dist/
         │
         v
Phase 5: Real-Time Nagios Monitoring & Incident Sync
   ├── Connect read-only status ingestion service from Management EC2
   ├── Verify live sync of all 11 Nagios services into database
   └── Test real-time dashboard updates & alert handling
         │
         v
Phase 6: Puppet Module Integration & Final Idempotency Validation
   ├── Update Puppet Apache module for idempotent management
   ├── Execute Puppet agent test to verify zero configuration drift
   └── Final security review, audit sign-off, and handoff
```

---

## 11. Compliance Summary & Safety Rules

During this specification phase:
* **Zero software installed:** No packages or dependencies were installed on EC2 instances.
* **Zero database changes:** No tables, databases, or credentials were created.
* **Zero service interruptions:** Puppet Server, Nagios Core, Apache, and MySQL remain running normally.
* **Zero security group modifications:** Port 3306 remains restricted strictly to the private VPC network.
* **Zero sensitive data exposed:** No passwords, tokens, or private keys were logged.

**Status:** Implementation plan updated and finalized. Standing by for your approval to proceed to Phase 2 (Local Application Engineering & Mock Verification).
