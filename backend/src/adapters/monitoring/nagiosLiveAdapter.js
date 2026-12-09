// backend/src/adapters/monitoring/nagiosLiveAdapter.js
// Parses real Nagios status.dat block-format files.
//
// MODES:
//   1. Local fixture (default, development) — reads from tests/fixtures/monitoring/
//   2. Future remote mode — HTTP fetch from VPC telemetry agent (not yet active)
//
// Mode is selected by NAGIOS_DATA_SOURCE env var:
//   'fixture'  — read local fixture file (default)
//   'remote'   — fetch from NAGIOS_TELEMETRY_URL (not yet implemented — throws clearly)

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { fetchRemoteTelemetry } from './telemetryClient.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const FIXTURE_DIR = path.resolve(__dirname, '../../../tests/fixtures/monitoring');
const DEFAULT_FIXTURE = 'nagios_status_block.dat';

// ─── State normalisation ──────────────────────────────────────────────────────

const HOST_STATE = { '0': 'UP', '1': 'DOWN', '2': 'UNREACHABLE', '3': 'UNKNOWN' };
const SVC_STATE  = { '0': 'OK', '1': 'WARNING', '2': 'CRITICAL',  '3': 'UNKNOWN' };

export function normaliseHostState(code) {
  return HOST_STATE[String(code)] ?? 'UNKNOWN';
}

export function normaliseSvcState(code) {
  return SVC_STATE[String(code)] ?? 'UNKNOWN';
}

export function parseEpoch(raw) {
  if (!raw || raw === '0') return null;
  const epoch = parseInt(raw, 10);
  if (isNaN(epoch) || epoch <= 0) return null;
  return new Date(epoch * 1000).toISOString();
}

// ─── Status.dat block parser ──────────────────────────────────────────────────

/**
 * Parse a raw Nagios status.dat string in block format.
 *
 * @param {string} raw - full contents of a status.dat file
 * @returns {{ hosts: object[], services: object[] }}
 * @throws {Error} if the file contains no recognisable blocks or input is invalid
 */
export function parseStatusDat(raw) {
  if (!raw || typeof raw !== 'string') {
    throw new Error('nagiosLiveAdapter: parseStatusDat received empty or non-string input');
  }

  const hosts = [];
  const services = [];

  const BLOCK_RE = /(\w+)\s*\{([^}]*)\}/gs;
  let totalBlocks = 0;

  for (const match of raw.matchAll(BLOCK_RE)) {
    totalBlocks++;
    const blockType = match[1].toLowerCase();
    const body = match[2];

    const attrs = {};
    for (const line of body.split('\n')) {
      const eqIdx = line.indexOf('=');
      if (eqIdx < 1) continue;
      const key = line.slice(0, eqIdx).trim();
      const val = line.slice(eqIdx + 1).trim();
      if (key) attrs[key] = val;
    }

    if (blockType === 'hoststatus') {
      hosts.push(parseHostBlock(attrs));
    } else if (blockType === 'servicestatus') {
      services.push(parseServiceBlock(attrs));
    }
  }

  if (totalBlocks === 0) {
    throw new Error('nagiosLiveAdapter: no blocks found in status.dat — file may be empty or malformed');
  }

  return { hosts, services };
}

function parseHostBlock(attrs) {
  const hostname = attrs.host_name || 'unknown';
  const stateCode = attrs.current_state ?? '3';
  const hostState = normaliseHostState(stateCode);
  const lastCheck = parseEpoch(attrs.last_check);

  return {
    hostname,
    host_state: hostState,
    private_ip: hostname === 'puppet' ? (process.env.MANAGEMENT_PRIVATE_IP || '172.31.12.154') : hostname === 'appserver' ? (process.env.APPSERVER_PRIVATE_IP || '172.31.39.58') : null,
    public_ip: hostname === 'puppet' ? (process.env.MANAGEMENT_PUBLIC_IP || 'MANAGEMENT_PUBLIC_IP') : hostname === 'appserver' ? (process.env.APPSERVER_PUBLIC_IP || 'APPLICATION_PUBLIC_IP') : null,
    role: hostname === 'puppet' ? 'management' : hostname === 'appserver' ? 'application' : 'unknown',
    os: 'Ubuntu 24.04',
    cpu: '2 vCPU',
    ram: hostname === 'puppet' ? '4 GB' : '2 GB',
    puppet_managed: hostname === 'appserver',
    last_seen: lastCheck ?? new Date().toISOString(),
    monitoring_source: process.env.NAGIOS_DATA_SOURCE && process.env.NAGIOS_DATA_SOURCE.toLowerCase() === 'remote' ? 'nagios_live_ec2' : 'nagios_live_fixture',
    plugin_output: attrs.plugin_output || null,
    performance_data: attrs.performance_data || null,
    check_latency_ms: attrs.check_latency ? Math.round(parseFloat(attrs.check_latency) * 1000) : null,
    state_type: attrs.state_type === '1' ? 'HARD' : 'SOFT',
    is_flapping: attrs.is_flapping === '1',
    scheduled_downtime_depth: parseInt(attrs.scheduled_downtime_depth ?? '0', 10),
  };
}

function parseServiceBlock(attrs) {
  const hostname = attrs.host_name || 'unknown';
  const name = attrs.service_description || 'unknown';
  const stateCode = attrs.current_state ?? '3';
  const state = normaliseSvcState(stateCode);
  const lastCheck = parseEpoch(attrs.last_check);

  return {
    hostname,
    name,
    check_command: attrs.check_command || null,
    state,
    state_type: attrs.state_type === '1' ? 'HARD' : 'SOFT',
    current_attempt: parseInt(attrs.current_attempt ?? '1', 10),
    max_attempts: parseInt(attrs.max_attempts ?? '3', 10),
    last_check: lastCheck,
    response_time_ms: attrs.check_execution_time
      ? Math.round(parseFloat(attrs.check_execution_time) * 1000)
      : null,
    output: attrs.plugin_output || '',
    perfdata: attrs.performance_data || null,
    is_flapping: attrs.is_flapping === '1',
    monitoring_source: process.env.NAGIOS_DATA_SOURCE && process.env.NAGIOS_DATA_SOURCE.toLowerCase() === 'remote' ? 'nagios_live_ec2' : 'nagios_live_fixture',
  };
}

// ─── Data source selection ────────────────────────────────────────────────────

function loadStatusDat() {
  let source = (process.env.NAGIOS_DATA_SOURCE || 'fixture').toLowerCase();
  if (!source || source === 'undefined' || source === 'null') {
    source = 'fixture';
  }

  if (source === 'remote') {
    if (!process.env.TELEMETRY_REMOTE_ENABLED && !process.env.TELEMETRY_API_KEY) {
      throw new Error(
        'nagiosLiveAdapter: NAGIOS_DATA_SOURCE=remote is not yet active. ' +
        'The VPC telemetry agent has not been deployed on the Management EC2. ' +
        'Set NAGIOS_DATA_SOURCE=fixture for local development.'
      );
    }
    return fetchRemoteTelemetry('/nagios/status');
  }

  if (source === 'fixture') {
    const fixtureName = process.env.NAGIOS_FIXTURE_FILE || DEFAULT_FIXTURE;
    const fixturePath = path.join(FIXTURE_DIR, fixtureName);

    if (!fs.existsSync(fixturePath)) {
      throw new Error(
        `nagiosLiveAdapter: fixture file not found: ${fixturePath}. ` +
        `Set NAGIOS_FIXTURE_FILE to an existing file in ${FIXTURE_DIR}.`
      );
    }

    return fs.readFileSync(fixturePath, 'utf-8');
  }

  throw new Error(
    `nagiosLiveAdapter: unknown NAGIOS_DATA_SOURCE="${source}". Supported: 'fixture', 'remote'.`
  );
}

// ─── Normalised output builders ───────────────────────────────────────────────

export function buildMonitoringData(parsed) {
  const { hosts, services } = parsed;

  const servers = hosts.map((h, idx) => ({
    id: idx + 1,
    hostname: h.hostname,
    role: h.role,
    private_ip: h.private_ip,
    public_ip: h.public_ip,
    os: h.os,
    cpu: h.cpu,
    ram: h.ram,
    puppet_managed: h.puppet_managed,
    host_state: h.host_state,
    last_seen: h.last_seen,
    monitoring_source: process.env.NAGIOS_DATA_SOURCE && process.env.NAGIOS_DATA_SOURCE.toLowerCase() === 'remote' ? 'nagios_live_ec2' : 'nagios_live_fixture',
    telemetry_updated_at: new Date().toISOString(),
  }));

  const serverByHostname = {};
  for (const s of servers) serverByHostname[s.hostname] = s;

  let svcIdCounter = 1;
  const svcList = [];
  for (const svc of services) {
    const parentServer = serverByHostname[svc.hostname];
    const serverId = parentServer ? parentServer.id : 1;

    svcList.push({
      id: svcIdCounter++,
      server_id: serverId,
      name: svc.name,
      check_command: svc.check_command,
      state: svc.state,
      state_type: svc.state_type,
      current_attempt: svc.current_attempt,
      max_attempts: svc.max_attempts,
      last_check: svc.last_check,
      response_time_ms: svc.response_time_ms,
      output: svc.output,
      perfdata: svc.perfdata,
      monitoring_source: process.env.NAGIOS_DATA_SOURCE && process.env.NAGIOS_DATA_SOURCE.toLowerCase() === 'remote' ? 'nagios_live_ec2' : 'nagios_live_fixture',
    });
  }

  let incIdCounter = 1;
  const incidents = [];
  for (const svc of svcList) {
    if (svc.state !== 'OK') {
      incidents.push({
        id: incIdCounter++,
        service_id: svc.id,
        severity: svc.state === 'CRITICAL' ? 'CRITICAL' : svc.state === 'WARNING' ? 'MEDIUM' : 'LOW',
        status: 'OPEN',
        detection_time: svc.last_check || new Date().toISOString(),
        notes: svc.output,
      });
    }
  }

  const snapshots = svcList
    .filter((svc) => svc.last_check)
    .map((svc) => ({
      captured_at: svc.last_check,
      server_id: svc.server_id,
      service_id: svc.id,
      state: svc.state,
      response_time_ms: svc.response_time_ms,
    }));

  return { servers, services: svcList, incidents, snapshots };
}

function loadData() {
  const raw = loadStatusDat();
  if (raw instanceof Promise) {
    return raw.then((r) => buildMonitoringData(parseStatusDat(r)));
  }
  const parsed = parseStatusDat(raw);
  return buildMonitoringData(parsed);
}

export function getServers() {
  const data = loadData();
  if (data instanceof Promise) {
    return data.then((d) => d.servers);
  }
  return data.servers;
}

export function getServices() {
  const data = loadData();
  if (data instanceof Promise) {
    return data.then((d) => d.services);
  }
  return data.services;
}

export function getIncidents() {
  const data = loadData();
  if (data instanceof Promise) {
    return data.then((d) => d.incidents);
  }
  return data.incidents;
}

export function getSnapshots() {
  const data = loadData();
  if (data instanceof Promise) {
    return data.then((d) => d.snapshots);
  }
  return data.snapshots;
}
