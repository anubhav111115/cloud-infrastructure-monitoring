# Phase 2.3 — Environment Audit Report

**Project:** Cloud Infrastructure Automation and Intelligent Server Monitoring System (`CloudOps Control Center`)  
**Course:** INT333 — Advanced Configuration Management  
**Scope:** Local Windows 11 Acceptance Testing (No AWS / No Production Changes)  

## 1. Host & Runtime Versions

| Component | Verified Value |
| :--- | :--- |
| Operating System | Windows 11 (PowerShell 5.1) |
| Node.js | `v26.13.1` (`C:\Program Files\nodejs`) |
| npm | `11.20.0` |
| Docker Engine | `29.9.3` (build `5457199`) |

## 2. Isolated MySQL 8.4 Test Container

| Property | Value |
| :--- | :--- |
| Container Name | `cloudops-mysql-test` |
| Image / Version | `mysql:8.4` (`8.4.13`) |
| Port Mapping | `127.0.0.1:3307 -> 3306/tcp` |
| Database | `cloudops_db` |
| Volume | `cloudops_mysql_test_data` |
| Health | `Up`, ready for connections, 13 initial tables + `schema_migrations` verified |

## 3. Repository Audit Findings (Initial State vs. Remediated)

1. **`backend/src/index.js`**: Contained CommonJS `require('./routes/servers.js')` inside an `"type": "module"` ES module package; missing `dotenv` initialization, CSRF middleware, centralized error handler, and route mounts for `/services`, `/users`, `/roles`, `/sessions`, `/incidents`, `/metrics`, `/audit`. **Fixed.**
2. **`backend/src/data/users.js`**: Did not export `users`, causing module import errors in `authController.js`, `auth.js`, `authorization.js`, and `users.js`. **Replaced in-memory `users` usage with live MySQL 8.4 queries.**
3. **`backend/src/routes/users.js`**: Used `require('bcryptjs').hashSync(password, 12)` in an ES module and lacked privilege escalation guards. **Rewritten to async `bcrypt.hash(..., 12)` and MySQL-backed RBAC.**
4. **`backend/src/config/db.js`**: Silently fell back to `pool = null` on DB error, and `dotenv` was missing from `backend/package.json`. **Installed `dotenv`, removed silent null fallback, added `testConnection()` and `withTransaction()`.**
5. **`backend/package.json`**: Jest script lacked `--experimental-vm-modules` for ES module tests. **Updated `"test"` script.**
6. **`frontend/src/`**: `App.jsx` imported 14 pages and `ProtectedRoute.jsx` that did not exist on disk, and `postcss.config.js` was missing. **Implemented all 14 pages, `AuthContext`, `ProtectedRoute`, `AppLayout`, `api.js` interceptor, and `postcss.config.js`.**
