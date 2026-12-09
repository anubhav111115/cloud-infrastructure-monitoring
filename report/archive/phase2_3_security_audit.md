# Phase 2.3 — Security & Dependency Audit Report (Final)

## 1. Dependency Vulnerability Remediation

### Backend (`backend/`)
- **Initial Findings:** `3 vulnerabilities (2 moderate, 1 high)`
  - `minimatch` (`7.0.0 - 11.0.0`, moderate) via `nodemon` -> **Resolved** via non-breaking `npm audit fix`.
  - `zod` (`<4.6.6`, high, GHSA-mrhx-c7xc-m3w5) -> **Resolved** by upgrading to `zod@^4.6.6` and updating `.errors` -> `.issues` in `authController.js` and `users.js`; verified with all 24 Jest tests.
- **Final `npm audit` Result:** **`found 0 vulnerabilities`** (**PASS**).

### Frontend (`frontend/`)
- **Initial Findings:** `4 vulnerabilities (3 moderate, 1 high)`
  - `esbuild` (`<=0.24.2`, moderate) & `vite` (`<=6.4.3`, high) -> **Resolved** by upgrading `vite@^8.3.8` and `@vitejs/plugin-react@latest`.
  - `react-router` / `react-router-dom` (`6.0.0 - 7.17.0`, moderate) -> **Resolved** by upgrading to `react-router-dom@^7.18.7`.
  - Dev-test dependencies (`vitest`, `@playwright/test`) installed on patched versions (`vitest@^5.1.1`).
- **Final `npm audit` Result:** **`found 0 vulnerabilities`** (**PASS**).

## 2. Application Security Controls Verified

- Asynchronous `bcrypt` (cost 12), password complexity validation, and one-time transactional Super Admin setup.
- 15m access JWT (in-memory on client) + 7d `HttpOnly`, `SameSite=Strict` refresh token (SHA-256 hashed in MySQL `user_sessions`) with transactional rotation and `session_family_id` reuse revocation (`TOKEN_REUSE_DETECTED` in `activity_logs`).
- Brute-force protection (5 failures -> `423 Locked`), `login_attempts` logging, CSRF `Origin`/`Referer` check (`403`), CORS (`FRONTEND_ORIGIN`), and rate limiting.
- DB-backed RBAC (`SUPER_ADMIN`, `ADMIN`, `VIEWER`) with privilege escalation guards.
