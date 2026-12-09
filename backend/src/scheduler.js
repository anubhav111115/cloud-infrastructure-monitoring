// backend/src/scheduler.js
// Controlled synchronization scheduler for automated background monitoring telemetry.
//
// SAFETY GUARANTEES:
// - Disabled by default (requires MONITORING_SCHEDULER_ENABLED=true)
// - Never connects to AWS directly (uses selected monitoring adapter)
// - Prevents overlapping executions using mutex check
// - Graceful shutdown supported via stopScheduler()
// - Catches all errors safely without crashing the Express process

import cron from 'node-cron';
import { syncMonitoringData, getIsSyncing } from './services/monitoring/monitoringSyncService.js';
import { logSyncError } from './services/monitoring/monitoringPersistenceService.js';

let cronTask = null;
let intervalTimer = null;
let isSchedulerRunning = false;

export function isRunning() {
  return isSchedulerRunning;
}

/**
 * Start the monitoring synchronization scheduler.
 * Returns true if started, false if disabled by configuration.
 *
 * @param {object} [options]
 * @param {boolean} [options.force=false] - override env check (for unit testing)
 * @param {string} [options.cronExpr]
 * @param {number} [options.intervalMs]
 * @returns {boolean}
 */
export function startScheduler(options = {}) {
  const isEnabled = options.force || process.env.MONITORING_SCHEDULER_ENABLED === 'true';

  if (!isEnabled) {
    // Disabled by default
    return false;
  }

  if (isSchedulerRunning) {
    console.log('[Scheduler] Already running');
    return true;
  }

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
      try {
        await logSyncError({
          adapter: process.env.MONITORING_MODE || 'unknown',
          errorType: 'SCHEDULER_ERROR',
          errorMessage: err.message,
        });
      } catch (logErr) {
        console.error('[Scheduler] Failed to log scheduler error to DB:', logErr.message);
      }
    }
  };

  // Support timer-based interval for rapid unit testing
  if (options.intervalMs || process.env.MONITORING_SCHEDULER_INTERVAL_MS) {
    const ms = options.intervalMs || parseInt(process.env.MONITORING_SCHEDULER_INTERVAL_MS, 10);
    intervalTimer = setInterval(runSync, ms);
    isSchedulerRunning = true;
    console.log(`[Scheduler] Started with interval ${ms}ms`);
    return true;
  }

  // Standard cron schedule
  const cronExpr = options.cronExpr || process.env.MONITORING_SCHEDULER_CRON || '*/5 * * * *';

  if (!cron.validate(cronExpr)) {
    console.error(`[Scheduler] Invalid cron expression: "${cronExpr}". Scheduler not started.`);
    return false;
  }

  cronTask = cron.schedule(cronExpr, runSync);
  isSchedulerRunning = true;
  console.log(`[Scheduler] Started with cron pattern "${cronExpr}"`);
  return true;
}

/**
 * Stop the scheduler gracefully.
 */
export function stopScheduler() {
  if (cronTask) {
    cronTask.stop();
    cronTask = null;
  }
  if (intervalTimer) {
    clearInterval(intervalTimer);
    intervalTimer = null;
  }
  isSchedulerRunning = false;
  console.log('[Scheduler] Stopped gracefully');
}
