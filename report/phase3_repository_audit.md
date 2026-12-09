# Phase 3 — Repository Audit Report

**Project:** Cloud Infrastructure Automation and Intelligent Server Monitoring System (`CloudOps Control Center`)  
**Course:** INT333 — Advanced Configuration Management  
**Audit Scope:** Complete local repository inspection (Read-Only Planning; no AWS/production mutation)  

---

## 1. Existing Backend Architecture & APIs (`backend/`)

- **Runtime & Framework:** Node.js `v26.13.1`, Express `^4.19.2`, ES Modules (`"type": "module"`), `mysql2/promise`, `bcryptjs` (cost 12), `jsonwebtoken`, `zod@^4.6.6`, `helmet`, `cors`, `cookie-parser`, `express-rate-limit`.
- **Database Layer (`backend/src/config/db.js`):** MySQL connection pool (`getPool`, `testConnection`, `query`, `withTransaction`, `closePool`) configured via `backend/.env` (`DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DB_NAME`).
- **Implemented API Routes (`backend/src/index.js`):**
  - `GET /api/v1/health` — DB-verified health check (`database: connected`).
  - `/api/v1/auth/*` — `GET /setup-status`, `POST /setup` (transactional one-time Super Admin), `POST /login` (lockout + `login_attempts`), `POST /refresh` (rotation + `session_family_id` reuse revocation), `POST /logout`, `POST /logout-all`, `GET /me`, `PUT /change-password`, `POST /forgot-password`, `POST /reset-password`, `POST /verify-email`, `POST /resend-verification`.
  - `/api/v1/users/*` — MySQL-backed CRUD, status toggle, unlock, delete (with privilege escalation guards).
  - `/api/v1/roles/*` — System roles and DB-mapped permissions.
  - `/api/v1/sessions/*` — Active/historical session listing and revocation.
  - `/api/v1/audit/*` — `GET /logs` and `GET /login-attempts`.
  - `/api/v1/servers`, `/api/v1/services`, `/api/v1/services/:id/force-check`, `/api/v1/incidents`, `/api/v1/incidents/:id/resolve`, `/api/v1/metrics/snapshots` — **Currently backed by `mockMonitoringAdapter.js`**.

## 2. Existing Frontend Pages & Dashboards (`frontend/`)

- **Stack:** React 18, Vite `8.3.8`, Tailwind CSS, React Router `7.18.7`, Axios (`withCredentials: true` + silent refresh interceptor in `src/services/api.js`), Recharts, Lucide icons.
- **Implemented Views (14 routes in `src/App.jsx`):**
  - Auth/Public: `Login.jsx`, `Setup.jsx`, `ForgotPassword.jsx`, `ResetPassword.jsx`.
  - Monitoring: `Dashboard.jsx` (stat cards + Recharts latency line chart), `Servers.jsx`, `Services.jsx` (with role-gated Force Check), `Incidents.jsx` (with role-gated Resolve).
  - Account/Admin: `Profile.jsx`, `ChangePassword.jsx`, `UserManagement.jsx`, `RolesPermissions.jsx`, `Sessions.jsx`, `AuditLogs.jsx`.
- **Test Coverage:** 13 Vitest + RTL unit/component tests and 3 Playwright Chrome E2E tests passing locally.

## 3. Database Schema (`database/`)

- **Migrations:** `001_initial.sql` and `002_security_and_seed.sql` tracked in `schema_migrations`.
- **Auth & RBAC Tables (8):** `roles`, `permissions`, `role_permissions`, `admin_users`, `user_sessions`, `login_attempts`, `password_reset_tokens`, `email_verification_tokens`, `activity_logs` (9 auth/audit tables + `schema_migrations`).
- **Monitoring Tables (4 — currently unused by runtime routes):** `servers`, `monitored_services`, `incidents`, `monitoring_snapshots`.

## 4. Existing Monitoring Adapters & Integrations

- **Monitoring Adapter (`backend/src/services/mockMonitoringAdapter.js`):** Static in-memory mock returning 2 servers (`puppet`, `appserver`), 11 services (including `Swap` `CRITICAL`), 1 open incident (with in-memory override map in `incidents.js`), and 7 generated snapshot points.
- **Nagios Integration:** **Not implemented** in `backend/` (only helper shell scripts exist in `scripts/`).
- **Puppet Integration:** **Not implemented** in `backend/` (no Puppet catalog/report API or Puppet-managed Apache VirtualHost manifest for CloudOps yet).

## 5. Configuration Files & Environment Variables

- `backend/.env.example`: `NODE_ENV`, `PORT`, `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DB_NAME`, `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, `FRONTEND_ORIGIN`, `SMTP_*`.
- `frontend/vite.config.js`: Dev proxy `/api` -> `http://localhost:5000`.
