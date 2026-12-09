// backend/src/adapters/monitoring/puppetLiveAdapter.js
// Parses real Puppet YAML report structures (last_run_summary.yaml and Puppet transaction reports).
//
// MODES:
//   1. Local fixture (default, development) — reads from tests/fixtures/monitoring/
//   2. Future remote mode — HTTP fetch from VPC telemetry agent (not yet active)
//
// Mode is selected by PUPPET_DATA_SOURCE env var:
//   'fixture'  — read local fixture file (default)
//   'remote'   — fetch from PUPPET_TELEMETRY_URL (throws clear error in local phase)

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import yaml from 'yaml';
import { fetchRemoteTelemetry } from './telemetryClient.js';
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const FIXTURE_DIR = path.resolve(__dirname, '../../fixtures/monitoring');
const DEFAULT_FIXTURE = 'puppet_last_run_summary.yaml';

/**
 * Parse a raw Puppet YAML report string.
 * Supports:
 *   1. Puppet last_run_summary.yaml format
 *   2. Full Puppet Transaction Report format (Puppet::Transaction::Report)
 *
 * @param {string} rawYaml - raw YAML content
 * @param {object} [options] - optional overrides (e.g., nodeName)
 * @returns {object} normalised Puppet summary object
 */
export function parsePuppetReport(rawYaml, options = {}) {
  if (!rawYaml || typeof rawYaml !== 'string' || !rawYaml.trim()) {
    throw new Error('puppetLiveAdapter: parsePuppetReport received empty or invalid input');
  }

  let doc;
  try {
    doc = yaml.parse(rawYaml);
  } catch (err) {
    throw new Error(`puppetLiveAdapter: malformed Puppet YAML report: ${err.message}`);
  }

  if (!doc || typeof doc !== 'object') {
    throw new Error('puppetLiveAdapter: parsed YAML did not yield a valid object');
  }

  // 1. Node identity
  // Full reports have 'host', summary reports may specify 'host', 'node', or fallback to option/env
  const nodeName = doc.host || doc.node || options.nodeName || process.env.PUPPET_NODE_NAME || 'appserver';

  // 2. Report timestamp
  let lastRunAt = null;
  if (doc.time) {
    if (typeof doc.time === 'object' && doc.time.last_run) {
      // Summary format: time.last_run is epoch seconds
      const epoch = parseInt(doc.time.last_run, 10);
      if (!isNaN(epoch) && epoch > 0) {
        lastRunAt = new Date(epoch * 1000).toISOString();
      }
    } else if (typeof doc.time === 'string' || typeof doc.time === 'number') {
      const d = new Date(doc.time);
      if (!isNaN(d.getTime())) {
        lastRunAt = d.toISOString();
      }
    }
  }

  // 3. Report status: 'unchanged', 'changed', 'failed', etc.
  const status = (doc.status || 'unknown').toLowerCase();

  // 4. Resources metrics
  const resources = doc.resources || {};
  const changedResources = parseInt(resources.changed ?? doc.changes?.total ?? 0, 10);
  const failedResources = parseInt(resources.failed ?? doc.events?.failure ?? 0, 10);
  const outOfSync = parseInt(resources.out_of_sync ?? 0, 10);
  const totalResources = parseInt(resources.total ?? 0, 10);

  // 5. Corrective changes / drift indicators
  // Supported only where report includes 'corrective_change' or 'out_of_sync'
  const hasCorrectiveChange = doc.corrective_change === true || (parseInt(doc.corrective_changes ?? 0, 10) > 0);
  const driftDetected = hasCorrectiveChange || outOfSync > 0 || failedResources > 0;

  // 6. Report summary text
  const summaryText = `Puppet status: ${status} | total: ${totalResources}, changed: ${changedResources}, failed: ${failedResources}, out_of_sync: ${outOfSync}`;

  return {
    node: nodeName,
    puppet_version: doc.version?.puppet || null,
    last_run_at: lastRunAt,
    status,
    changed_resources: changedResources,
    failed_resources: failedResources,
    out_of_sync: outOfSync,
    total_resources: totalResources,
    drift_detected: driftDetected,
    corrective_change: hasCorrectiveChange,
    summary: summaryText,
    raw_summary: {
      version: doc.version,
      resources: doc.resources,
      status: doc.status,
      time: doc.time?.last_run,
    },
  };
}

/**
 * Normalise parsed Puppet report data into the common CloudOps server monitoring schema.
 *
 * @param {object} parsed - parsed report object from parsePuppetReport
 * @returns {{ servers: object[], services: object[], incidents: object[], snapshots: object[] }}
 */
export function normalizePuppetData(parsed) {
  const server = {
    id: 2, // Maps canonically to appserver in CloudOps infrastructure topology
    hostname: parsed.node,
    role: 'application',
    private_ip: '172.31.39.58',
    public_ip: 'APPLICATION_PUBLIC_IP',
    os: 'Ubuntu 24.04',
    cpu: null,
    ram: null,
    puppet_managed: true,
    last_seen: parsed.last_run_at || new Date().toISOString(),
    monitoring_source: process.env.PUPPET_DATA_SOURCE && process.env.PUPPET_DATA_SOURCE.toLowerCase() === 'remote' ? 'puppet_live_ec2' : 'puppet_live_fixture',
    puppet_last_run_at: parsed.last_run_at,
    puppet_run_status: parsed.status,
    puppet_changed_resources: parsed.changed_resources,
    puppet_failed_resources: parsed.failed_resources,
    puppet_drift_detected: parsed.drift_detected,
    puppet_report_summary: parsed.summary,
    telemetry_updated_at: new Date().toISOString(),
  };

  const incidents = [];
  if (parsed.status === 'failed' || parsed.failed_resources > 0) {
    incidents.push({
      id: 101,
      service_id: 1, // linked to managed service context
      severity: 'CRITICAL',
      status: 'OPEN',
      detection_time: parsed.last_run_at || new Date().toISOString(),
      notes: `Puppet catalog execution failed: ${parsed.failed_resources} failed resource(s).`,
    });
  }

  return {
    servers: [server],
    services: [], // Puppet does not report Nagios service checks
    incidents,
    snapshots: [],
  };
}

/**
 * Load raw report content based on PUPPET_DATA_SOURCE env var.
 *   'fixture' (default) — reads from tests/fixtures/monitoring/
 *   'remote'            — fetch from PUPPET_TELEMETRY_URL (blocked in local phase)
 */
function loadPuppetRaw() {
  let source = (process.env.PUPPET_DATA_SOURCE || 'fixture').toLowerCase();
  if (!source || source === 'undefined' || source === 'null') {
    source = 'fixture';
  }

  if (source === 'remote') {
    if (!process.env.TELEMETRY_REMOTE_ENABLED && !process.env.TELEMETRY_API_KEY) {
      throw new Error(
        'puppetLiveAdapter: PUPPET_DATA_SOURCE=remote is not yet active. ' +
        'The VPC telemetry agent has not been deployed on the Management EC2. ' +
        'Use PUPPET_DATA_SOURCE=fixture for local development.'
      );
    }
    return fetchRemoteTelemetry('/puppet/summary');
  }

  if (source === 'local') {
    const filePath = process.env.PUPPET_SUMMARY_FILE || '/opt/puppetlabs/puppet/cache/state/last_run_summary.yaml';
    let resolvedPath = filePath;
    if (!path.isAbsolute(filePath)) {
      resolvedPath = path.resolve(process.cwd(), filePath);
    }
    if (!fs.existsSync(resolvedPath)) {
        throw new Error(`puppetLiveAdapter: Puppet summary file not found at ${filePath}`);
    }
    const stats = fs.statSync(resolvedPath);
    const MAX_FILE_BYTES = 10 * 1024 * 1024; // 10 MiB
    if (stats.size > MAX_FILE_BYTES) {
      throw new Error(`puppetLiveAdapter: Puppet summary file exceeds ${MAX_FILE_BYTES} bytes`);
    }
    return fs.readFileSync(resolvedPath, 'utf-8');
  }

  if (source === 'fixture') {
    const fixtureFile = process.env.MONITORING_PUPPET_FIXTURE || DEFAULT_FIXTURE;
    const fixturePath = path.join(FIXTURE_DIR, fixtureFile);

    if (!fs.existsSync(fixturePath)) {
      throw new Error(`puppetLiveAdapter: Puppet fixture not found at ${fixturePath}`);
    }
    return fs.readFileSync(fixturePath, 'utf-8');
  }

  throw new Error(`puppetLiveAdapter: unsupported PUPPET_DATA_SOURCE="${source}". Supported: 'fixture', 'remote', 'local'.`);
}


/**
 * Main adapter entry points.
 */
export function getData() {
  const raw = loadPuppetRaw();
  if (raw instanceof Promise) {
    return raw.then((r) => normalizePuppetData(parsePuppetReport(r)));
  }
  const parsed = parsePuppetReport(raw);
  return normalizePuppetData(parsed);
}

export function getServers() {
  const data = getData();
  if (data instanceof Promise) {
    return data.then((d) => d.servers);
  }
  return data.servers;
}

export function getServices() {
  const data = getData();
  if (data instanceof Promise) {
    return data.then((d) => d.services);
  }
  return data.services;
}

export function getIncidents() {
  const data = getData();
  if (data instanceof Promise) {
    return data.then((d) => d.incidents);
  }
  return data.incidents;
}

export function getSnapshots() {
  const data = getData();
  if (data instanceof Promise) {
    return data.then((d) => d.snapshots);
  }
  return data.snapshots;
}
