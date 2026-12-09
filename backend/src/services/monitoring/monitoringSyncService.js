// backend/src/services/monitoring/monitoringSyncService.js
// Synchronizes monitoring data from the selected provider into MySQL persistence,
// tracking duration, sync history, and error logs safely.

import {
  getServers,
  getServices,
  getSnapshots,
  getMonitoringMode,
} from '../../adapters/monitoring/monitoringProvider.js';
import { reconcileServiceIncidents } from './monitoringPersistenceService.js';
import {
  upsertServers,
  upsertServices,
  upsertIncidents,
  upsertSnapshots,
  recordSyncHistory,
  logSyncError,
} from './monitoringPersistenceService.js';

let isSyncing = false;

export function getIsSyncing() {
  return isSyncing;
}

/**
 * Synchronize monitoring data into MySQL persistence.
 *
 * @param {object} [options]
 * @param {'manual'|'scheduler'} [options.triggeredBy='manual']
 * @param {number|null} [options.userId=null]
 * @returns {Promise<object>} sync summary
 */
export async function syncMonitoringData({ triggeredBy = 'manual', userId = null } = {}) {
  if (isSyncing) {
    throw new Error('Synchronization already in progress');
  }

  isSyncing = true;
  const startTime = Date.now();
  const mode = getMonitoringMode();
  const errors = [];

  let servers = [];
  let services = [];
  let incidents = [];
  let snapshots = [];

  try {
    // 1. Fetch from monitoring provider with per-domain error isolation
    try {
      servers = await Promise.resolve(getServers());
    } catch (err) {
      errors.push({ domain: 'servers', message: err.message });
      await logSyncError({
        adapter: mode,
        errorType: 'SERVERS_FETCH_ERROR',
        errorMessage: err.message,
      });
    }

    try {
      services = await Promise.resolve(getServices());
    } catch (err) {
      errors.push({ domain: 'services', message: err.message });
      await logSyncError({
        adapter: mode,
        errorType: 'SERVICES_FETCH_ERROR',
        errorMessage: err.message,
      });
    }

    try {
      incidents = await Promise.resolve(getIncidents());
    } catch (err) {
      errors.push({ domain: 'incidents', message: err.message });
      await logSyncError({
        adapter: mode,
        errorType: 'INCIDENTS_FETCH_ERROR',
        errorMessage: err.message,
      });
    }

    try {
      snapshots = await Promise.resolve(getSnapshots());
    } catch (err) {
      errors.push({ domain: 'snapshots', message: err.message });
      await logSyncError({
        adapter: mode,
        errorType: 'SNAPSHOTS_FETCH_ERROR',
        errorMessage: err.message,
      });
    }

    // 2. Persist data into MySQL
    let serversInserted = 0;
    let servicesInserted = 0;
    let incidentsInserted = 0;
    let snapshotsInserted = 0;

    if (servers.length) {
      try {
        serversInserted = await upsertServers(servers);
      } catch (err) {
        errors.push({ domain: 'servers_persistence', message: err.message });
        await logSyncError({
          adapter: mode,
          errorType: 'SERVERS_PERSIST_ERROR',
          errorMessage: err.message,
        });
      }
    }

    if (services.length) {
      try {
        servicesInserted = await upsertServices(services);
        // Reconcile incidents based on updated service states
        const incidentResult = await reconcileServiceIncidents(services);
        // incidentsInserted now reflects created+resolved counts
        incidentsInserted = incidentResult.created + incidentResult.resolved;
      } catch (err) {
        errors.push({ domain: 'services_persistence', message: err.message });
        await logSyncError({
          adapter: mode,
          errorType: 'SERVICES_PERSIST_ERROR',
          errorMessage: err.message,
        });
      }
    }


    if (incidents.length) {
      try {
        incidentsInserted = await upsertIncidents(incidents);
      } catch (err) {
        errors.push({ domain: 'incidents_persistence', message: err.message });
        await logSyncError({
          adapter: mode,
          errorType: 'INCIDENTS_PERSIST_ERROR',
          errorMessage: err.message,
        });
      }
    }

    if (snapshots.length) {
      try {
        snapshotsInserted = await upsertSnapshots(snapshots);
      } catch (err) {
        errors.push({ domain: 'snapshots_persistence', message: err.message });
        await logSyncError({
          adapter: mode,
          errorType: 'SNAPSHOTS_PERSIST_ERROR',
          errorMessage: err.message,
        });
      }
    }

    // 3. Determine status
    const durationMs = Date.now() - startTime;
    let status = 'SUCCESS';
    if (errors.length > 0) {
      status = (serversInserted || servicesInserted || incidentsInserted || snapshotsInserted)
        ? 'PARTIAL'
        : 'FAILED';
    }

    // 4. Record history
    let historyId = null;
    try {
      historyId = await recordSyncHistory({
        triggeredBy,
        userId,
        monitoringMode: mode,
        serversUpserted: serversInserted,
        servicesUpserted: servicesInserted,
        incidentsUpserted: incidentsInserted,
        snapshotsInserted: snapshotsInserted,
        durationMs,
        status,
      });
    } catch (err) {
      console.error('[monitoringSyncService] Failed to record sync history:', err.message);
    }

    return {
      historyId,
      status,
      durationMs,
      monitoringMode: mode,
      serversInserted,
      servicesInserted,
      incidentsInserted,
      snapshotsInserted,
      errors,
      triggeredBy,
    };
  } finally {
    isSyncing = false;
  }
}
