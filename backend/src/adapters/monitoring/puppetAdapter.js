// backend/src/adapters/monitoring/puppetAdapter.js
// Parses Puppet report data from JSON fixture files and provides monitoring data.
// Supports success, failure, and drift reports via separate fixture files.

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Directory where fixture JSON files are stored.
const fixturesDir = path.resolve(__dirname, '../../tests/fixtures/monitoring');

/**
 * Read a JSON fixture file synchronously.
 * @param {string} fileName - fixture file name.
 * @returns {object} parsed JSON report.
 */
function readFixture(fileName) {
  const fixturePath = path.join(fixturesDir, fileName);
  if (!fs.existsSync(fixturePath)) {
    throw new Error(`Puppet fixture not found: ${fileName}`);
  }
  const raw = fs.readFileSync(fixturePath, 'utf-8');
  return JSON.parse(raw);
}

/**
 * Normalizes a Puppet report into the common monitoring shape.
 * Returns an object containing arrays for servers, services, incidents, snapshots.
 * Currently we only expose server‑level telemetry (services etc. can be added later).
 */
function parseReport(report) {
  const server = {
    id: 1,
    hostname: report.node || 'unknown',
    role: 'unknown',
    private_ip: null,
    public_ip: null,
    os: null,
    cpu: null,
    ram: null,
    puppet_managed: true,
    last_seen: new Date().toISOString(),
    monitoring_source: 'puppet',
    puppet_last_run_at: report.last_run ? new Date(report.last_run * 1000).toISOString() : null,
    puppet_run_status: report.status || null,
    puppet_changed_resources: report.changed_resources ?? 0,
    puppet_failed_resources: report.failed_resources ?? 0,
    puppet_drift_detected: !!report.drift_detected,
    puppet_report_summary: report.summary || null,
    telemetry_updated_at: new Date().toISOString(),
  };
  // No service‑level data for now.
  return { servers: [server], services: [], incidents: [], snapshots: [] };
}

/**
 * Determines which fixture to load.
 * Environment variable MONITORING_PUPPET_FIXTURE can be set to a specific JSON file.
 * Defaults to 'puppet_success.json'.
 */
function loadReport() {
  const fixture = process.env.MONITORING_PUPPET_FIXTURE || 'puppet_success.json';
  return readFixture(fixture);
}

export function getServers() {
  const report = loadReport();
  return parseReport(report).servers;
}

export function getServices() {
  const report = loadReport();
  return parseReport(report).services;
}

export function getIncidents() {
  const report = loadReport();
  return parseReport(report).incidents;
}

export function getSnapshots() {
  const report = loadReport();
  return parseReport(report).snapshots;
}
