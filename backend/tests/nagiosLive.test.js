import {
  parseStatusDat,
  normaliseHostState,
  normaliseSvcState,
  parseEpoch,
  buildMonitoringData,
  getServers,
  getServices,
  getIncidents,
  getSnapshots,
} from '../src/adapters/monitoring/nagiosLiveAdapter.js';

describe('Nagios Live Adapter Unit & Parsing Tests', () => {
  const sampleDat = `
info {
	created=1748167200
	version=4.5.9
}
hoststatus {
	host_name=appserver
	current_state=0
	plugin_output=PING OK - Packet loss = 0%, RTA = 0.74 ms
	performance_data=rta=0.744ms;3000.000;5000.000;0; pl=0%;80;100;;
	last_check=1748167200
	state_type=1
}
hoststatus {
	host_name=puppet
	current_state=1
	plugin_output=HOST DOWN
	performance_data=
	last_check=1748167150
	state_type=1
}
servicestatus {
	host_name=appserver
	service_description=HTTP Web Server
	current_state=0
	plugin_output=HTTP OK: HTTP/1.1 200 OK
	performance_data=time=0.045s;;;0.000000
	last_check=1748167200
	check_execution_time=0.045
	current_attempt=1
	max_attempts=3
	state_type=1
}
servicestatus {
	host_name=puppet
	service_description=Swap Usage
	current_state=2
	plugin_output=SWAP CRITICAL: 0% free
	performance_data=swap=0MB;0;0;0;0
	last_check=1748167000
	check_execution_time=0.010
	current_attempt=3
	max_attempts=3
	state_type=1
}
`;

  test('normaliseHostState maps state codes correctly', () => {
    expect(normaliseHostState('0')).toBe('UP');
    expect(normaliseHostState(0)).toBe('UP');
    expect(normaliseHostState('1')).toBe('DOWN');
    expect(normaliseHostState('2')).toBe('UNREACHABLE');
    expect(normaliseHostState('3')).toBe('UNKNOWN');
    expect(normaliseHostState('99')).toBe('UNKNOWN');
    expect(normaliseHostState(null)).toBe('UNKNOWN');
  });

  test('normaliseSvcState maps service status codes correctly', () => {
    expect(normaliseSvcState('0')).toBe('OK');
    expect(normaliseSvcState(0)).toBe('OK');
    expect(normaliseSvcState('1')).toBe('WARNING');
    expect(normaliseSvcState('2')).toBe('CRITICAL');
    expect(normaliseSvcState('3')).toBe('UNKNOWN');
    expect(normaliseSvcState('xyz')).toBe('UNKNOWN');
  });

  test('parseEpoch parses unix epoch into ISO timestamp', () => {
    expect(parseEpoch('1748167200')).toBe('2025-05-25T10:00:00.000Z');
    expect(parseEpoch('0')).toBeNull();
    expect(parseEpoch('')).toBeNull();
    expect(parseEpoch('invalid')).toBeNull();
  });

  test('parseStatusDat extracts multiple hosts and services accurately', () => {
    const { hosts, services } = parseStatusDat(sampleDat);

    expect(hosts).toHaveLength(2);
    expect(hosts[0].hostname).toBe('appserver');
    expect(hosts[0].host_state).toBe('UP');
    expect(hosts[0].plugin_output).toContain('PING OK');
    expect(hosts[0].performance_data).toContain('rta=0.744ms');

    expect(hosts[1].hostname).toBe('puppet');
    expect(hosts[1].host_state).toBe('DOWN');

    expect(services).toHaveLength(2);
    expect(services[0].name).toBe('HTTP Web Server');
    expect(services[0].state).toBe('OK');
    expect(services[0].response_time_ms).toBe(45);

    expect(services[1].name).toBe('Swap Usage');
    expect(services[1].state).toBe('CRITICAL');
    expect(services[1].current_attempt).toBe(3);
    expect(services[1].max_attempts).toBe(3);
  });

  test('buildMonitoringData creates normalised servers, services, and auto-created incidents', () => {
    const parsed = parseStatusDat(sampleDat);
    const data = buildMonitoringData(parsed);

    expect(data.servers).toHaveLength(2);
    expect(data.services).toHaveLength(2);
    expect(data.incidents).toHaveLength(1); // Swap Usage is CRITICAL
    expect(data.incidents[0].severity).toBe('CRITICAL');
    expect(data.incidents[0].notes).toBe('SWAP CRITICAL: 0% free');
    expect(data.snapshots).toHaveLength(2);
  });

  test('parseStatusDat throws on empty, null, or malformed status.dat', () => {
    expect(() => parseStatusDat('')).toThrow('parseStatusDat received empty');
    expect(() => parseStatusDat(null)).toThrow('parseStatusDat received empty');
    expect(() => parseStatusDat('random junk with no blocks')).toThrow('no blocks found in status.dat');
  });

  test('getServers, getServices, getIncidents, getSnapshots work with realistic fixture file', () => {
    const servers = getServers();
    expect(Array.isArray(servers)).toBe(true);
    expect(servers.length).toBeGreaterThanOrEqual(2);

    const services = getServices();
    expect(Array.isArray(services)).toBe(true);
    expect(services.length).toBeGreaterThanOrEqual(4);

    const incidents = getIncidents();
    expect(Array.isArray(incidents)).toBe(true);

    const snapshots = getSnapshots();
    expect(Array.isArray(snapshots)).toBe(true);
  });

  test('remote mode throws clear error in local environment', () => {
    const prev = process.env.NAGIOS_DATA_SOURCE;
    try {
      process.env.NAGIOS_DATA_SOURCE = 'remote';
      expect(() => getServers()).toThrow('NAGIOS_DATA_SOURCE=remote is not yet active');
    } finally {
      process.env.NAGIOS_DATA_SOURCE = prev;
    }
  });
});
