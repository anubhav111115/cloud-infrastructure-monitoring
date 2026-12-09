import request from 'supertest';
import app from '../src/index.js';
import { query, closePool } from '../src/config/db.js';

const PASS = 'CloudOps!2026#Mon';
const EMAIL = 'mon.super@cloudops.local';

describe('Mock Monitoring Adapter Acceptance Tests', () => {
  let token;

  beforeAll(async () => {
    await query('DELETE FROM activity_logs');
    await query('DELETE FROM user_sessions');
    await query('DELETE FROM admin_users');

    await request(app).post('/api/v1/auth/setup').send({ email: EMAIL, password: PASS, full_name: 'Mon Super' });
    const loginRes = await request(app).post('/api/v1/auth/login').send({ email: EMAIL, password: PASS });
    token = loginRes.body.accessToken;
  });

  afterAll(async () => {
    await query('DELETE FROM activity_logs');
    await query('DELETE FROM user_sessions');
    await query('DELETE FROM admin_users');
    await closePool();
  });

  test('GET /api/v1/servers returns 2 mocked servers (puppet, appserver)', async () => {
    const res = await request(app).get('/api/v1/servers').set('Authorization', `Bearer ${token}`);
    expect(res.statusCode).toBe(200);
    expect(res.body.source).toBe('mock_adapter');
    expect(res.body.servers).toHaveLength(2);
    expect(res.body.servers.map((s) => s.hostname)).toEqual(['puppet', 'appserver']);
  });

  test('GET /api/v1/services returns 11 services with Swap CRITICAL', async () => {
    const res = await request(app).get('/api/v1/services').set('Authorization', `Bearer ${token}`);
    expect(res.statusCode).toBe(200);
    expect(res.body.services).toHaveLength(11);
    const swap = res.body.services.find((s) => s.name === 'Swap');
    expect(swap).toBeDefined();
    expect(swap.state).toBe('CRITICAL');
  });

  test('GET /api/v1/incidents and PUT /api/v1/incidents/1/resolve', async () => {
    const listRes = await request(app).get('/api/v1/incidents').set('Authorization', `Bearer ${token}`);
    expect(listRes.statusCode).toBe(200);
    expect(listRes.body.incidents.length).toBeGreaterThanOrEqual(1);

    const resolveRes = await request(app)
      .put('/api/v1/incidents/1/resolve')
      .set('Authorization', `Bearer ${token}`)
      .send({ notes: 'Verified expected AMI swap state' });
    expect(resolveRes.statusCode).toBe(200);
    expect(resolveRes.body.incident.status).toBe('RESOLVED');
  });

  test('GET /api/v1/metrics/snapshots returns time-series points', async () => {
    const res = await request(app).get('/api/v1/metrics/snapshots').set('Authorization', `Bearer ${token}`);
    expect(res.statusCode).toBe(200);
    expect(Array.isArray(res.body.snapshots)).toBe(true);
    expect(res.body.snapshots.length).toBeGreaterThanOrEqual(6);
  });
});
