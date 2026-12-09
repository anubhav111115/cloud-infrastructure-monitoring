# Phase 2.3 — Database Verification Report

## 1. Connection & Least-Privilege User

- **Host / Port:** `127.0.0.1:3307` (`cloudops-mysql-test`, MySQL `8.4.13`)
- **Database:** `cloudops_db`
- **Application User:** `'cloudops_app'@'%'`
- **Grants:** `GRANT SELECT, INSERT, UPDATE, DELETE ON cloudops_db.* TO 'cloudops_app'@'%'` (no `DROP`, `ALTER`, `SUPER`, or `GRANT OPTION`).
- **Configuration:** Stored in gitignored `backend/.env` (credentials redacted).

## 2. Migration Execution & Idempotency

Created `database/migrations/002_security_and_seed.sql` (MySQL 8.4 stored-procedure column/index guards) and executed it **twice** against `cloudops_db`:

- **Run 1:** Exit code `0` — created `schema_migrations`, added security columns (`full_name`, `email_verified`, `failed_login_attempts`, `locked_until`, `last_login_at`, `last_login_ip` on `admin_users`; `session_family_id`, `revoked_reason`, `revoked_at` on `user_sessions`), added indexes, and seeded roles/permissions.
- **Run 2 (Idempotency):** Exit code `0` — zero duplicate-column or duplicate-key errors.

## 3. Verified Schema & Seed State

- **`schema_migrations`:** `001_initial.sql`, `002_security_and_seed.sql`
- **14 Tables Verified:** `activity_logs`, `admin_users`, `email_verification_tokens`, `incidents`, `login_attempts`, `monitored_services`, `monitoring_snapshots`, `password_reset_tokens`, `permissions`, `role_permissions`, `roles`, `schema_migrations`, `servers`, `user_sessions`.
- **Roles (`roles`):** `1: SUPER_ADMIN`, `2: ADMIN`, `3: VIEWER`
- **Permissions (`permissions`):** `13` rows seeded; `role_permissions` mapped `SUPER_ADMIN` (13), `ADMIN` (9), `VIEWER` (3).
