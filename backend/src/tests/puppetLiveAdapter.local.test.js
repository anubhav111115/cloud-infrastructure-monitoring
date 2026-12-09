import { getData, getServers, getIncidents } from '../../src/adapters/monitoring/puppetLiveAdapter.js';
import fs from 'fs';
import { fileURLToPath } from 'url';
import path from 'path';
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);


const fixturePath = path.resolve(__dirname, '../../src/fixtures/monitoring/puppet_last_run_summary.yaml');

describe('puppetLiveAdapter – local mode', () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    process.env = { ...originalEnv };
    process.env.PUPPET_DATA_SOURCE = 'local';
    process.env.PUPPET_SUMMARY_FILE = fixturePath;
  });

  afterAll(() => {
    process.env = originalEnv;
  });

  test('getData returns normalized server with appserver identity', async () => {
    const data = await getData();
    expect(data.servers).toHaveLength(1);
    const server = data.servers[0];
    expect(server.hostname).toBe('appserver');
    expect(server.role).toBe('application');
    expect(server.private_ip).toBe('172.31.39.58');
    expect(server.monitoring_source).toBe('puppet_live_fixture');
  });

  test('missing puppet summary file throws error', async () => {
    process.env.PUPPET_SUMMARY_FILE = '/nonexistent/path.yaml';
    await expect(getData()).rejects.toThrow(/Puppet summary file not found/);
  });

  test('malformed yaml throws parsing error', async () => {
    // Create a temporary malformed file
    const badPath = path.resolve(__dirname, 'bad_summary.yaml');
    fs.writeFileSync(badPath, '{ not: yaml: }');
    process.env.PUPPET_SUMMARY_FILE = badPath;
    await expect(getData()).rejects.toThrow(/malformed Puppet YAML report/);
    fs.unlinkSync(badPath);
  });

  test('absolute path handling works', async () => {
    const absolutePath = path.resolve(__dirname, '../../src/fixtures/monitoring/puppet_last_run_summary.yaml');
    process.env.PUPPET_SUMMARY_FILE = absolutePath;
    const data = await getData();
    expect(data.servers[0].hostname).toBe('appserver');
  });

  test('file size limit is enforced', async () => {
    const largePath = path.resolve(__dirname, 'large_summary.yaml');
    const overSize = 10 * 1024 * 1024 + 1; // 10 MiB + 1 byte
    const buffer = Buffer.alloc(overSize, 'a');
    fs.writeFileSync(largePath, buffer);
    process.env.PUPPET_SUMMARY_FILE = largePath;
    await expect(getData()).rejects.toThrow(/Puppet summary file exceeds/);
    fs.unlinkSync(largePath);
  });

  test('no fixture fallback when in local mode', async () => {
    const tempPath = path.resolve(__dirname, 'temp_summary.yaml');
    fs.copyFileSync(fixturePath, tempPath);
    process.env.PUPPET_SUMMARY_FILE = tempPath;
    fs.unlinkSync(tempPath);
    await expect(getData()).rejects.toThrow(/Puppet summary file not found/);
  });
});
