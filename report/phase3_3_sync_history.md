# Phase 3.3 — Synchronization History & Persistence Documentation

**Modules:**  
- `backend/src/services/monitoring/monitoringSyncService.js`  
- `backend/src/services/monitoring/monitoringPersistenceService.js`  
- `backend/src/routes/monitoringSync.js`  
**Test Suite:** `backend/tests/syncHistory.test.js` (7 tests passing)  
**Status:** IMPLEMENTED & VERIFIED LOCALLY  

---

## 1. Overview

The monitoring synchronization subsystem orchestrates the ingestion of server states, service health checks, active incidents, and time-series snapshots into MySQL persistence. Phase 3.3 adds end-to-end sync auditing, per-adapter execution metrics, duration tracking, partial-failure handling, and secret-redacted error logging.

---

## 2. Key Architecture Features

### 2.1 Concurrency Protection (`isSyncing` Mutex)
Prevents overlapping sync runs (whether triggered manually or by the background scheduler). If an execution is in progress:
```javascript
if (isSyncing) {
  throw new Error('Synchronization already in progress');
}
```

### 2.2 Per-Domain Isolation & Partial-Failure Handling
Data retrieval is segmented by domain (`servers`, `services`, `incidents`, `snapshots`). If a single adapter or domain encounters an error:
1. The error is captured and logged into `sync_error_logs`.
2. Other healthy domains continue processing.
3. The sync outcome status is marked `PARTIAL` (if at least one category was persisted) or `FAILED` (if none succeeded).
4. Full details are recorded in `monitoring_sync_history`.

### 2.3 Secret Redaction (`sanitizeErrorMessage`)
Before writing any error to `sync_error_logs` or returning error messages, sensitive tokens are redacted:
- Bearer tokens: `Bearer [REDACTED]`
- Passwords and secrets: `password=[REDACTED]`, `apiKey=[REDACTED]`
- JSON Web Tokens: `[JWT_REDACTED]`

### 2.4 Duplicate-Safe Persistence
All upsert functions use MySQL's `ON DUPLICATE KEY UPDATE` with unique keys:
- `servers`: `UNIQUE(hostname)`
- `monitored_services`: `UNIQUE(server_id, name)`
- `incidents`: `PRIMARY KEY(id)`
Successive sync executions update records idempotently without duplicate key collisions.

---

## 3. API Endpoints

All endpoints are protected by JWT authentication and RBAC permissions:

| Endpoint | Method | Permission | Description |
|:---|:---:|:---|:---|
| `/api/v1/monitoringSync` | POST | `monitoring:sync` | Triggers immediate sync; returns summary |
| `/api/v1/monitoringSync/history` | GET | `infrastructure:read` | Returns audit history list (`limit`, `offset`) |
| `/api/v1/monitoringSync/errors` | GET | `infrastructure:read` | Returns error logs list (`limit`, `offset`) |

### Example Sync Response
```json
{
  "message": "Synchronization completed",
  "summary": {
    "historyId": 5,
    "status": "SUCCESS",
    "durationMs": 50,
    "monitoringMode": "mock",
    "serversInserted": 2,
    "servicesInserted": 11,
    "incidentsInserted": 1,
    "snapshotsInserted": 7,
    "errors": [],
    "triggeredBy": "manual"
  },
  "source": "mock_adapter"
}
```

---

## 4. Test Evidence

From `backend/tests/syncHistory.test.js`:
- ✅ `sanitizeErrorMessage strips Bearer tokens, passwords, and JWTs`
- ✅ `syncMonitoringData persists data and records history in database`
- ✅ `Subsequent sync updates existing records without duplicate key errors`
- ✅ `logSyncError logs sanitized errors to sync_error_logs`
- ✅ `POST /api/v1/monitoringSync triggers sync via API with RBAC`
- ✅ `GET /api/v1/monitoringSync/history and /errors return audit records`
- ✅ `Unauthenticated calls to /api/v1/monitoringSync return 401`
