// backend/src/services/mockMonitoringAdapter.js
// Returns static mock data for servers, services, incidents, and snapshots.

export const getServers = () => {
  return [
    {
      id: 1,
      hostname: 'puppet',
      role: 'management',
      private_ip: '172.31.12.154',
      public_ip: '198.51.100.10',
      os: 'Ubuntu 24.04',
      cpu: '2 vCPU',
      ram: '4 GB',
      puppet_managed: true,
      last_seen: new Date().toISOString(),
    },
    {
      id: 2,
      hostname: 'appserver',
      role: 'application',
      private_ip: '172.31.39.58',
      public_ip: '203.0.113.20',
      os: 'Ubuntu 24.04',
      cpu: '2 vCPU',
      ram: '4 GB',
      puppet_managed: true,
      last_seen: new Date().toISOString(),
    },
  ];
};

export const getServices = () => {
  // Eleven services as described in the specification.
  const base = [
    { name: 'HTTP', check_command: 'check_http', state: 'OK', response_time_ms: 45 },
    { name: 'SSH', check_command: 'check_ssh', state: 'OK', response_time_ms: 30 },
    { name: 'MySQL', check_command: 'check_mysql', state: 'OK', response_time_ms: 55 },
    { name: 'Disk /', check_command: 'check_disk', state: 'OK', response_time_ms: 20 },
    { name: 'Memory', check_command: 'check_mem', state: 'OK', response_time_ms: 25 },
    { name: 'CPU Load', check_command: 'check_load', state: 'OK', response_time_ms: 15 },
    { name: 'Swap', check_command: 'check_swap', state: 'CRITICAL', response_time_ms: 0, output: 'SWAP USAGE CRITICAL – no swap configured (expected)' },
    { name: 'Ping', check_command: 'check_ping', state: 'OK', response_time_ms: 10 },
    { name: 'DNS', check_command: 'check_dns', state: 'OK', response_time_ms: 12 },
    { name: 'Apache', check_command: 'check_http -H localhost', state: 'OK', response_time_ms: 40 },
    { name: 'NTP', check_command: 'check_ntp', state: 'OK', response_time_ms: 5 },
  ];
  // assign server ids (1 for management, 2 for app) alternately
  return base.map((svc, idx) => ({
    id: idx + 1,
    server_id: idx % 2 === 0 ? 1 : 2,
    ...svc,
    last_check: new Date().toISOString(),
    output: svc.output || `Service ${svc.name} OK`,
    check_attempt: 1,
  }));
};

export const getIncidents = () => {
  // Example incidents based on service failures (e.g., Swap CRITICAL)
  return [
    {
      id: 1,
      service_id: 7,
      severity: 'CRITICAL',
      status: 'OPEN',
      detection_time: new Date().toISOString(),
      notes: 'Swap not configured on management server – expected condition.',
    },
  ];
};

export const getSnapshots = () => {
  // Generate simple time series for the past hour (6 points)
  const now = Date.now();
  const points = [];
  for (let i = 6; i >= 0; i--) {
    const ts = new Date(now - i * 10 * 60 * 1000).toISOString(); // every 10 min
    points.push({
      captured_at: ts,
      server_id: 1,
      service_id: 1,
      state: 'OK',
      response_time_ms: 45 + Math.round(Math.random() * 5),
    });
  }
  return points;
};
