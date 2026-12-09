import {
  getServers,
  getServices,
  getIncidents,
  getSnapshots,
  getMonitoringMode,
  getMonitoringSource,
} from '../src/adapters/monitoring/monitoringProvider.js';

describe('Monitoring Provider Configuration & Adapter Selection Tests', () => {
  const originalMode = process.env.MONITORING_MODE;
  const originalNagiosSource = process.env.NAGIOS_DATA_SOURCE;
  const originalPuppetSource = process.env.PUPPET_DATA_SOURCE;

  afterEach(() => {
    if (originalMode !== undefined) process.env.MONITORING_MODE = originalMode;
    else delete process.env.MONITORING_MODE;

    if (originalNagiosSource !== undefined) process.env.NAGIOS_DATA_SOURCE = originalNagiosSource;
    else delete process.env.NAGIOS_DATA_SOURCE;

    if (originalPuppetSource !== undefined) process.env.PUPPET_DATA_SOURCE = originalPuppetSource;
    else delete process.env.PUPPET_DATA_SOURCE;
  });

  test('MOCK mode returns mock adapter data with source mock_adapter', () => {
    process.env.MONITORING_MODE = 'mock';

    expect(getMonitoringMode()).toBe('mock');
    expect(getMonitoringSource()).toBe('mock_adapter');

    const servers = getServers();
    expect(servers).toHaveLength(2);
    expect(servers.map((s) => s.hostname)).toEqual(['puppet', 'appserver']);

    const services = getServices();
    expect(services).toHaveLength(11);
  });

  test('LIVE mode returns combined live fixture data with source live_fixture', () => {
    process.env.MONITORING_MODE = 'live';
    delete process.env.NAGIOS_DATA_SOURCE;
    delete process.env.PUPPET_DATA_SOURCE;

    expect(getMonitoringMode()).toBe('live');
    expect(getMonitoringSource()).toBe('live_fixture');

    const servers = getServers();
    expect(servers.length).toBeGreaterThanOrEqual(2);
    const appserver = servers.find((s) => s.hostname === 'appserver');
    expect(appserver).toBeDefined();
    expect(appserver.puppet_managed).toBe(true);

    const services = getServices();
    expect(services.length).toBeGreaterThanOrEqual(4);

    const incidents = getIncidents();
    expect(Array.isArray(incidents)).toBe(true);
  });

  test('NAGIOS_LIVE mode returns Nagios live data with source nagios_live_fixture', () => {
    process.env.MONITORING_MODE = 'nagios_live';
    delete process.env.NAGIOS_DATA_SOURCE;

    expect(getMonitoringSource()).toBe('nagios_live_fixture');
    const servers = getServers();
    expect(servers.length).toBeGreaterThanOrEqual(2);
  });

  test('PUPPET_LIVE mode returns Puppet live data with source puppet_live_fixture', () => {
    process.env.MONITORING_MODE = 'puppet_live';
    delete process.env.PUPPET_DATA_SOURCE;

    expect(getMonitoringSource()).toBe('puppet_live_fixture');
    const servers = getServers();
    expect(servers).toHaveLength(1);
    expect(servers[0].hostname).toBe('appserver');
  });

  test('Invalid MONITORING_MODE throws meaningful error and never silently falls back to mock', () => {
    process.env.MONITORING_MODE = 'unsupported_mode_123';

    expect(() => getMonitoringSource()).toThrow('Unsupported MONITORING_MODE "unsupported_mode_123"');
    expect(() => getServers()).toThrow('Unsupported MONITORING_MODE "unsupported_mode_123"');
    expect(() => getServices()).toThrow('Unsupported MONITORING_MODE "unsupported_mode_123"');
    expect(() => getIncidents()).toThrow('Unsupported MONITORING_MODE "unsupported_mode_123"');
  });

  test('Missing fixture throws clear error and does not silently fall back', () => {
    process.env.MONITORING_MODE = 'nagios_live';
    process.env.NAGIOS_FIXTURE_FILE = 'non_existent_fixture_9999.dat';

    try {
      expect(() => getServers()).toThrow('fixture file not found');
    } finally {
      delete process.env.NAGIOS_FIXTURE_FILE;
    }
  });
});
