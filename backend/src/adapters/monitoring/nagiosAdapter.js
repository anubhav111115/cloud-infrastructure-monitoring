// backend/src/adapters/monitoring/nagiosAdapter.js
// Parses Nagios status data from a fixture file and provides monitoring data.
// This implementation works with the local fixture "backend/tests/fixtures/monitoring/nagios_status_sample.dat".

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Helper to read the fixture file synchronously.
function readFixture() {
  const fixturePath = path.resolve(__dirname, '../../tests/fixtures/monitoring/nagios_status_sample.dat');
  return fs.readFileSync(fixturePath, 'utf-8');
}

// Nagios status line example (simplified):
// host_name;service_description;status_code;last_check;plugin_output;perf_data
// We'll parse each non‑empty line.
function parseStatusData(data) {
  const lines = data.split(/\r?\n/).filter((l) => l.trim() && !l.startsWith('#'));
  const servers = [];
  const services = [];
  const incidents = [];
  const snapshots = [];

  lines.forEach((line, idx) => {
    const [host, svc, statusCode, lastCheck, pluginOutput, perfData] = line.split(';');
    const stateMap = { '0': 'OK', '1': 'WARNING', '2': 'CRITICAL', '3': 'UNKNOWN' };
    const state = stateMap[statusCode] || 'UNKNOWN';
    // Create or reuse server entry.
    let server = servers.find((s) => s.hostname === host);
    if (!server) {
      server = {
        id: servers.length + 1,
        hostname: host,
        role: 'unknown',
        private_ip: null,
        public_ip: null,
        os: null,
        cpu: null,
        ram: null,
        puppet_managed: false,
        last_seen: new Date().toISOString(),
        monitoring_source: 'nagios',
      };
      servers.push(server);
    }
    const service = {
      id: services.length + 1,
      server_id: server.id,
      name: svc,
      check_command: svc,
      state,
      response_time_ms: null,
      last_check: new Date(parseInt(lastCheck, 10) * 1000).toISOString(),
      output: pluginOutput || '',
      perfdata: perfData || '',
    };
    services.push(service);
    if (state !== 'OK') {
      incidents.push({
        id: incidents.length + 1,
        service_id: service.id,
        severity: state,
        status: 'OPEN',
        detection_time: service.last_check,
        notes: pluginOutput,
      });
    }
    snapshots.push({
      captured_at: service.last_check,
      server_id: server.id,
      service_id: service.id,
      state,
      response_time_ms: null,
    });
  });
  return { servers, services, incidents, snapshots };
}

export function getServers() {
  const data = readFixture();
  return parseStatusData(data).servers;
}

export function getServices() {
  const data = readFixture();
  return parseStatusData(data).services;
}

export function getIncidents() {
  const data = readFixture();
  return parseStatusData(data).incidents;
}

export function getSnapshots() {
  const data = readFixture();
  return parseStatusData(data).snapshots;
}
