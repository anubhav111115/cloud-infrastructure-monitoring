// backend/src/adapters/monitoring/monitoringProvider.js
// Monitoring Provider selects the appropriate adapter based on MONITORING_MODE env var.
// Supported modes:
//   - 'mock' (default)      : static deterministic development data
//   - 'nagios'              : legacy Nagios fixture adapter (semicolon format)
//   - 'puppet'              : legacy Puppet fixture adapter (JSON format)
//   - 'live'                : combined Nagios Live + Puppet Live telemetry
//   - 'nagios_live'         : Nagios Live block-format adapter only
//   - 'puppet_live'         : Puppet Live YAML report adapter only
//
// NEVER silently falls back to mock data when an invalid or failing mode is configured.
// Reports precise source metadata distinguishing fixtures from actual EC2 telemetry.

import * as mockAdapter from './mockMonitoringAdapter.js';
import * as legacyNagiosAdapter from './nagiosAdapter.js';
import * as legacyPuppetAdapter from './puppetAdapter.js';
import * as nagiosLiveAdapter from './nagiosLiveAdapter.js';
import * as puppetLiveAdapter from './puppetLiveAdapter.js';

export function getMonitoringMode() {
  return (process.env.MONITORING_MODE || 'mock').toLowerCase().trim();
}

export function getMonitoringSource() {
  const mode = getMonitoringMode();
  switch (mode) {
    case 'mock':
      return 'mock_adapter';
    case 'nagios':
      return 'nagios_adapter';
    case 'puppet':
      return 'puppet_adapter';
    case 'nagios_live': {
      const src = (process.env.NAGIOS_DATA_SOURCE || 'fixture').toLowerCase();
      return src === 'remote' ? 'nagios_live_ec2' : 'nagios_live_fixture';
    }
    case 'puppet_live': {
      const src = (process.env.PUPPET_DATA_SOURCE || 'fixture').toLowerCase();
      return src === 'remote' ? 'puppet_live_ec2' : 'puppet_live_fixture';
    }
    case 'live': {
      const nagiosSrc = (process.env.NAGIOS_DATA_SOURCE || 'fixture').toLowerCase();
      const puppetSrc = (process.env.PUPPET_DATA_SOURCE || 'fixture').toLowerCase();
      if (nagiosSrc === 'remote' || puppetSrc === 'remote') {
        return 'live_remote';
      }
      return 'live_fixture';
    }
    default:
      throw new Error(
        `Unsupported MONITORING_MODE "${mode}". Supported: mock, nagios, puppet, live, nagios_live, puppet_live.`
      );
  }
}

function mergeServers(nagiosList, puppetList) {
  const puppetByHostname = {};
  for (const p of puppetList || []) {
    puppetByHostname[p.hostname] = p;
  }

  return (nagiosList || []).map((s) => {
    const puppetData = puppetByHostname[s.hostname];
    if (puppetData) {
      return {
        ...s,
        puppet_managed: true,
        puppet_last_run_at: puppetData.puppet_last_run_at,
        puppet_run_status: puppetData.puppet_run_status,
        puppet_changed_resources: puppetData.puppet_changed_resources,
        puppet_failed_resources: puppetData.puppet_failed_resources,
        puppet_drift_detected: puppetData.puppet_drift_detected,
        puppet_report_summary: puppetData.puppet_report_summary,
        telemetry_updated_at: new Date().toISOString(),
      };
    }
    return s;
  });
}

/**
 * Combines Nagios host status with Puppet telemetry for managed nodes.
 * Supports both synchronous fixture data and asynchronous remote promises.
 */
function getCombinedLiveServers() {
  const nagiosRes = nagiosLiveAdapter.getServers();
  let puppetRes = [];
  try {
    puppetRes = puppetLiveAdapter.getServers();
  } catch (err) {
    console.warn(`[monitoringProvider] Puppet telemetry warning: ${err.message}`);
  }

  if (nagiosRes instanceof Promise || puppetRes instanceof Promise) {
    return Promise.all([
      Promise.resolve(nagiosRes),
      Promise.resolve(puppetRes).catch(() => []),
    ]).then(([nList, pList]) => mergeServers(nList, pList));
  }

  return mergeServers(nagiosRes, puppetRes);
}

function selectAdapter() {
  const mode = getMonitoringMode();
  switch (mode) {
    case 'mock':
      return mockAdapter;
    case 'nagios':
      return legacyNagiosAdapter;
    case 'puppet':
      return legacyPuppetAdapter;
    case 'nagios_live':
      return nagiosLiveAdapter;
    case 'puppet_live':
      return puppetLiveAdapter;
    case 'live':
      return {
        getServers: getCombinedLiveServers,
        getServices: () => nagiosLiveAdapter.getServices(),
        getIncidents: () => {
          const nagiosRes = nagiosLiveAdapter.getIncidents();
          let puppetRes = [];
          try {
            puppetRes = puppetLiveAdapter.getIncidents();
          } catch (err) {
            console.warn(`[monitoringProvider] Puppet incident warning: ${err.message}`);
          }

          if (nagiosRes instanceof Promise || puppetRes instanceof Promise) {
            return Promise.all([
              Promise.resolve(nagiosRes),
              Promise.resolve(puppetRes).catch(() => []),
            ]).then(([nList, pList]) => [...(nList || []), ...(pList || [])]);
          }
          return [...nagiosRes, ...puppetRes];
        },
        getSnapshots: () => nagiosLiveAdapter.getSnapshots(),
      };
    default:
      throw new Error(
        `Unsupported MONITORING_MODE "${mode}". Supported: mock, nagios, puppet, live, nagios_live, puppet_live.`
      );
  }
}

export const getServers = () => selectAdapter().getServers();
export const getServices = () => selectAdapter().getServices();
export const getIncidents = () => selectAdapter().getIncidents();
export const getSnapshots = () => selectAdapter().getSnapshots();
