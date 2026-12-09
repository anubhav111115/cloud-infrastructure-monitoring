# Phase 3.3 — Monitoring Scheduler Documentation

**Module:** `backend/src/scheduler.js`  
**Test Suite:** `backend/tests/scheduler.test.js` (5 tests passing)  
**Status:** IMPLEMENTED & VERIFIED LOCALLY  

---

## 1. Overview & Operational Safety

The monitoring scheduler provides controlled background execution of telemetry synchronization. It is engineered with strict safeguards to prevent unexpected background activity during local testing and development.

### Safety Principles
1. **Disabled by Default:**
   - The scheduler will **never** start unless `MONITORING_SCHEDULER_ENABLED=true` is explicitly set in the environment.
   - Calling `startScheduler()` without this environment variable returns `false` and does not start any timer.
2. **No Automatic AWS Connectivity:**
   - The scheduler delegates all work to `syncMonitoringData()`. It does not contain any AWS SDK, EC2 client, or remote SSH logic.
3. **Overlapping Execution Prevention:**
   - Before firing a tick, the scheduler checks `getIsSyncing()`. If a manual or previous scheduled sync is still executing, the scheduled tick is safely skipped with a log warning.
4. **Graceful Shutdown:**
   - `stopScheduler()` clears all active cron tasks and interval timers cleanly.
   - Registered in `backend/src/index.js` to trigger on `SIGTERM` and `SIGINT` signals.

---

## 2. Configuration Parameters

| Environment Variable | Default | Allowed Values | Description |
|:---|:---:|:---:|:---|
| `MONITORING_SCHEDULER_ENABLED` | `false` | `true`, `false` | Master toggle to enable background scheduler |
| `MONITORING_SCHEDULER_CRON` | `*/5 * * * *` | Valid cron expression | Schedule pattern (every 5 minutes by default) |
| `MONITORING_SCHEDULER_INTERVAL_MS` | (none) | Integer ms | Optional interval timer override for rapid testing |

---

## 3. Implementation Detail

```javascript
export function startScheduler(options = {}) {
  const isEnabled = options.force || process.env.MONITORING_SCHEDULER_ENABLED === 'true';
  if (!isEnabled) return false;
  if (isSchedulerRunning) return true;

  const runSync = async () => {
    if (getIsSyncing()) {
      console.warn('[Scheduler] Previous synchronization still running, skipping scheduled tick');
      return;
    }
    try {
      const summary = await syncMonitoringData({ triggeredBy: 'scheduler', userId: null });
      console.log(`[Scheduler] Auto-sync finished: status=${summary.status}, duration=${summary.durationMs}ms`);
    } catch (err) {
      console.error('[Scheduler] Auto-sync execution failed:', err.message);
      await logSyncError({
        adapter: process.env.MONITORING_MODE || 'unknown',
        errorType: 'SCHEDULER_ERROR',
        errorMessage: err.message,
      });
    }
  };

  const cronExpr = options.cronExpr || process.env.MONITORING_SCHEDULER_CRON || '*/5 * * * *';
  if (!cron.validate(cronExpr)) return false;

  cronTask = cron.schedule(cronExpr, runSync);
  isSchedulerRunning = true;
  return true;
}
```

---

## 4. Test Evidence

From `backend/tests/scheduler.test.js`:
- ✅ `Scheduler is disabled by default when env var is absent`
- ✅ `Scheduler does not start when env var is explicitly false`
- ✅ `Scheduler starts when forced or enabled, and shuts down gracefully`
- ✅ `Scheduler rejects invalid cron expressions safely without throwing`
- ✅ `Scheduler starts with custom interval and stops cleanly`
