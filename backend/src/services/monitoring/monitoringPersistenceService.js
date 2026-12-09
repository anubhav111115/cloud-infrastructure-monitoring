
// backend/src/services/monitoring/monitoringPersistenceService.js
// Provides duplicate-safe upsert functions, sync history auditing, and error logging using MySQL.

import { getPool } from '../../config/db.js';

/**
 * Sanitize an error message or string so no passwords, tokens, or secrets are persisted.
 *
 * @param {string} msg
 * @returns {string} sanitized message
 */
export function sanitizeErrorMessage(msg) {
  if (!msg || typeof msg !== 'string') return '';
  return msg
    .replace(/Bearer\s+[A-Za-z0-9\-._~+/]+=*/gi, 'Bearer [REDACTED]')
    .replace(/(password|passwd|pwd|secret|token|apiKey|api_key)\s*[:=]\s*[\"']?[^\"'\s,;]+[\"']?/gi, '$1=[REDACTED]')
    .replace(/eyJ[A-Za-z0-9\-_=]+\.[A-Za-z0-9\-_=]+\.?[A-Za-z0-9\-_.+/=]*/g, '[JWT_REDACTED]');
}

export async function upsertServers(servers) {
  if (!servers?.length) return 0;
  const pool = getPool();
  const sql = `INSERT INTO servers (
                   id, hostname, role, host_state, private_ip, public_ip, os, cpu, ram,
                   puppet_managed, monitoring_source, puppet_last_run_at, puppet_run_status,
                   puppet_changed_resources, puppet_failed_resources, puppet_drift_detected,
                   puppet_report_summary, telemetry_updated_at, last_seen
                 )
                 VALUES ?
                 ON DUPLICATE KEY UPDATE
                   hostname = VALUES(hostname),
                   role = VALUES(role),
                   host_state = VALUES(host_state),
                   private_ip = VALUES(private_ip),
                   public_ip = VALUES(public_ip),
                   os = VALUES(os),
                   cpu = VALUES(cpu),
                   ram = VALUES(ram),
                   puppet_managed = VALUES(puppet_managed),
                   monitoring_source = VALUES(monitoring_source),
                   puppet_last_run_at = VALUES(puppet_last_run_at),
                   puppet_run_status = VALUES(puppet_run_status),
                   puppet_changed_resources = VALUES(puppet_changed_resources),
                   puppet_failed_resources = VALUES(puppet_failed_resources),
                   puppet_drift_detected = VALUES(puppet_drift_detected),
                   puppet_report_summary = VALUES(puppet_report_summary),
                   telemetry_updated_at = VALUES(telemetry_updated_at),
                   last_seen = VALUES(last_seen);`;

  const values = servers.map((s) => [
    s.id,
    s.hostname,
    s.role || 'unknown',
    s.host_state || 'UNKNOWN',
    s.private_ip,
    s.public_ip,
    s.os,
    s.cpu,
    s.ram,
    s.puppet_managed ? 1 : 0,
    s.monitoring_source || 'mock',
    s.puppet_last_run_at ? new Date(s.puppet_last_run_at) : null,
    s.puppet_run_status || null,
    s.puppet_changed_resources ?? 0,
    s.puppet_failed_resources ?? 0,
    s.puppet_drift_detected ? 1 : 0,
    s.puppet_report_summary || null,
    s.telemetry_updated_at ? new Date(s.telemetry_updated_at) : new Date(),
    s.last_seen ? new Date(s.last_seen) : new Date(),
  ]);

  const [result] = await pool.query(sql, [values]);
  return result.affectedRows;
}

export async function upsertServices(services) {
  if (!services?.length) return 0;
  const pool = getPool();
  const sql = `INSERT INTO monitored_services (
                   id, server_id, name, check_command, state, response_time_ms,
                   last_check, output, perfdata, check_attempt, monitoring_source
                 )
                 VALUES ?
                 ON DUPLICATE KEY UPDATE
                   server_id = VALUES(server_id),
                   name = VALUES(name),
                   check_command = VALUES(check_command),
                   state = VALUES(state),
                   response_time_ms = VALUES(response_time_ms),
                   last_check = VALUES(last_check),
                   output = VALUES(output),
                   perfdata = VALUES(perfdata),
                   check_attempt = VALUES(check_attempt),
                   monitoring_source = VALUES(monitoring_source);`;

  const values = services.map((s) => [
    s.id,
    s.server_id,
    s.name,
    s.check_command,
    s.state || 'UNKNOWN',
    s.response_time_ms ?? null,
    s.last_check ? new Date(s.last_check) : null,
    s.output ?? null,
    s.perfdata ?? null,
    s.current_attempt ?? s.check_attempt ?? 1,
    s.monitoring_source || 'mock',
  ]);

  const [result] = await pool.query(sql, [values]);
  return result.affectedRows;
}

/**
 * Incident reconciliation based on live service data.
 * - Creates an OPEN incident for every service in HARD CRITICAL state that does not already have an OPEN or ACKNOWLEDGED incident.
 * - Resolves existing OPEN/ACKNOWLEDGED incidents when the service state returns to OK.
 * Returns an object with counts of created and resolved incidents.
 */
export async function reconcileServiceIncidents(services) {
  const pool = getPool();
  let created = 0;
  let resolved = 0;

  for (const svc of services) {
    if (svc.state_type !== 'HARD') continue;
    const [existingRows] = await pool.query(
      'SELECT id, status FROM incidents WHERE service_id = ? AND status IN (\'OPEN\', \'ACKNOWLEDGED\')',
      [svc.id]
    );
    if (svc.state === 'CRITICAL') {
      if (existingRows.length === 0) {
        const severity = 'CRITICAL';
        const detectionTime = svc.last_check ? new Date(svc.last_check) : new Date();
        const notes = svc.output || null;
        await pool.execute(
          'INSERT INTO incidents (service_id, severity, status, detection_time, notes) VALUES (?, ?, \'OPEN\', ?, ?)',
          [svc.id, severity, detectionTime, notes]
        );
        created++;
      }
    } else if (svc.state === 'OK') {
      if (existingRows.length) {
        const incidentIds = existingRows.map(r => r.id);
        await pool.execute(
          `UPDATE incidents SET status = 'RESOLVED', resolution_time = NOW() WHERE id IN (${incidentIds.map(() => '?').join(',')})`,
          incidentIds
        );
        resolved += incidentIds.length;
      }
    }
  }
  return { created, resolved };
}

export async function upsertIncidents(incidents) {
  // No-op: incidents are handled via reconcileServiceIncidents.
  return 0;
}

export async function upsertSnapshots(snapshots) {
  if (!snapshots?.length) return 0;
  const pool = getPool();
  const sql = `INSERT INTO monitoring_snapshots (captured_at, server_id, service_id, state, response_time_ms)
               VALUES ?
               ON DUPLICATE KEY UPDATE
                 state = VALUES(state),
                 response_time_ms = VALUES(response_time_ms);`;

  const values = snapshots.map((s) => [
    s.captured_at ? new Date(s.captured_at) : new Date(),
    s.server_id,
    s.service_id,
    s.state,
    s.response_time_ms ?? null,
  ]);

  const [result] = await pool.query(sql, [values]);
  return result.affectedRows;
}

export async function recordSyncHistory({
  triggeredBy = 'manual',
  userId = null,
  monitoringMode,
  serversUpserted = 0,
  servicesUpserted = 0,
  incidentsUpserted = 0,
  snapshotsInserted = 0,
  durationMs = null,
  status = 'SUCCESS',
}) {
  const pool = getPool();
  const sql = `INSERT INTO monitoring_sync_history (
                   triggered_by, user_id, monitoring_mode, servers_upserted,
                   services_upserted, incidents_upserted, snapshots_inserted,
                   duration_ms, status
                 ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`;
  const [res] = await pool.execute(sql, [
    triggeredBy,
    userId,
    monitoringMode,
    serversUpserted,
    servicesUpserted,
    incidentsUpserted,
    snapshotsInserted,
    durationMs,
    status,
  ]);
  return res.insertId;
}

export async function logSyncError({ adapter, errorType, errorMessage }) {
  const pool = getPool();
  const cleanMsg = sanitizeErrorMessage(errorMessage);
  const sql = `INSERT INTO sync_error_logs (adapter, error_type, error_message) VALUES (?, ?, ?)`;
  const [res] = await pool.execute(sql, [adapter, errorType, cleanMsg]);
  return res.insertId;
}

export async function getSyncHistory({ limit = 20, offset = 0 } = {}) {
  const pool = getPool();
  const [rows] = await pool.query(
    'SELECT * FROM monitoring_sync_history ORDER BY synced_at DESC LIMIT ? OFFSET ?',
    [parseInt(limit, 10), parseInt(offset, 10)]
  );
  return rows;
}

export async function getSyncErrorLogs({ limit = 20, offset = 0 } = {}) {
  const pool = getPool();
  const [rows] = await pool.query(
    'SELECT * FROM sync_error_logs ORDER BY occurred_at DESC LIMIT ? OFFSET ?',
    [parseInt(limit, 10), parseInt(offset, 10)]
  );
  return rows;
}

export async function fetchIncidents({ status } = {}) {
  const pool = getPool();
  let sql = 'SELECT i.*, s.name AS service_name, srv.hostname AS server_hostname FROM incidents i\n    JOIN monitored_services s ON i.service_id = s.id\n    JOIN servers srv ON s.server_id = srv.id';
  const params = [];
  if (status) {
    sql += ' WHERE i.status = ?';
    params.push(status.toUpperCase());
  }
  const [rows] = await pool.query(sql, params);
  return rows;
}

export async function resolveIncident(id, notes = 'Resolved by operator') {
  const pool = getPool();
  await pool.execute(
    'UPDATE incidents SET status = \'RESOLVED\', resolution_time = NOW(), notes = ? WHERE id = ?',
    [notes, id]
  );
}
