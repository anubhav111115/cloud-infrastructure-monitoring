import {
  parsePuppetReport,
  normalizePuppetData,
  getServers,
  getIncidents,
} from '../src/adapters/monitoring/puppetLiveAdapter.js';

describe('Puppet Live Adapter Unit & Parsing Tests', () => {
  const successYaml = `
---
version:
  config: 1748080800
  puppet: "9.0.24.1"
resources:
  changed: 2
  failed: 0
  out_of_sync: 0
  total: 18
time:
  last_run: 1748167200
status: changed
corrective_change: false
`;

  const failureYaml = `
---
version:
  puppet: "9.0.24.1"
host: "appserver"
resources:
  changed: 0
  failed: 3
  out_of_sync: 2
  total: 15
time:
  last_run: 1748160000
status: failed
corrective_change: true
`;

  test('parsePuppetReport parses successful report YAML correctly', () => {
    const report = parsePuppetReport(successYaml, { nodeName: 'appserver' });

    expect(report.node).toBe('appserver');
    expect(report.puppet_version).toBe('9.0.24.1');
    expect(report.status).toBe('changed');
    expect(report.changed_resources).toBe(2);
    expect(report.failed_resources).toBe(0);
    expect(report.total_resources).toBe(18);
    expect(report.drift_detected).toBe(false);
    expect(report.last_run_at).toBe('2025-05-25T10:00:00.000Z');
  });

  test('parsePuppetReport parses failed report with drift and corrective changes', () => {
    const report = parsePuppetReport(failureYaml);

    expect(report.node).toBe('appserver');
    expect(report.status).toBe('failed');
    expect(report.failed_resources).toBe(3);
    expect(report.drift_detected).toBe(true);
    expect(report.corrective_change).toBe(true);
    expect(report.out_of_sync).toBe(2);
  });

  test('normalizePuppetData maps parsed fields into CloudOps server monitoring schema', () => {
    const report = parsePuppetReport(failureYaml);
    const data = normalizePuppetData(report);

    expect(data.servers).toHaveLength(1);
    const s = data.servers[0];
    expect(s.hostname).toBe('appserver');
    expect(s.puppet_managed).toBe(true);
    expect(s.puppet_run_status).toBe('failed');
    expect(s.puppet_failed_resources).toBe(3);
    expect(s.puppet_drift_detected).toBe(true);
    expect(s.monitoring_source).toBe('puppet_live_fixture');

    // Incident auto-created for failure
    expect(data.incidents).toHaveLength(1);
    expect(data.incidents[0].severity).toBe('CRITICAL');
    expect(data.incidents[0].notes).toContain('3 failed resource(s)');
  });

  test('parsePuppetReport handles missing fields gracefully with defaults', () => {
    const minimalYaml = `
---
status: unchanged
`;
    const report = parsePuppetReport(minimalYaml);
    expect(report.status).toBe('unchanged');
    expect(report.changed_resources).toBe(0);
    expect(report.failed_resources).toBe(0);
    expect(report.out_of_sync).toBe(0);
    expect(report.drift_detected).toBe(false);
    expect(report.last_run_at).toBeNull();
  });

  test('parsePuppetReport throws on malformed YAML or empty input', () => {
    expect(() => parsePuppetReport('')).toThrow('received empty');
    expect(() => parsePuppetReport(null)).toThrow('received empty');
    expect(() => parsePuppetReport('foo: [unclosed bracket')).toThrow('malformed Puppet YAML report');
  });

  test('getServers reads realistic fixture file', () => {
    const servers = getServers();
    expect(servers).toHaveLength(1);
    expect(servers[0].hostname).toBe('appserver');
    expect(servers[0].puppet_managed).toBe(true);
  });

  test('remote mode throws clear error in local environment', () => {
    const prev = process.env.PUPPET_DATA_SOURCE;
    try {
      process.env.PUPPET_DATA_SOURCE = 'remote';
      expect(() => getServers()).toThrow('PUPPET_DATA_SOURCE=remote is not yet active');
    } finally {
      process.env.PUPPET_DATA_SOURCE = prev;
    }
  });
});
