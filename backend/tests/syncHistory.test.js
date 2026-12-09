import request from 'supertest';
import app from '../src/index.js';
import { query, closePool } from '../src/config/db.js';
import {
  syncMonitoringData,
  getIsSyncing,
} from '../src/services/monitoring/monitoringSyncService.js';
import {
  sanitizeErrorMessage,
  logSyncError,
  getSyncErrorLogs,
  getSyncHistory,
} from '../src/services/monitoring/monitoringPersistenceService.js';

const PASS = 'CloudOps!2026#Sync';
const EMAIL = 'sync.super@cloudops.local';

describe('Synchronization History & Error Logging Acceptance Tests', () => {
  let token;
  let userId;

  beforeAll(async () => {
    await query('DELETE FROM sync_error_logs');
    await query('DELETE FROM monitoring_sync_history');
    await query('DELETE FROM activity_logs');
    await query('DELETE FROM user_sessions');
    await query('DELETE FROM admin_users');

    await request(app).post('/api/v1/auth/setup').send({
      email: EMAIL,
      password: PASS,
      full_name: 'Sync Super',
    });

    const loginRes = await request(app).post('/api/v1/auth/login').send({
      email: EMAIL,
      password: PASS,
    });
    token = loginRes.body.accessToken;
    userId = loginRes.body.user.id;
  });

  afterAll(async () => {
    await query('DELETE FROM sync_error_logs');
    await query('DELETE FROM monitoring_sync_history');
    await query('DELETE FROM activity_logs');
    await query('DELETE FROM user_sessions');
    await query('DELETE FROM admin_users');
    await closePool();
  });

  test('sanitizeErrorMessage strips Bearer tokens, passwords, and JWTs', () => {
    const raw = 'Failed with Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.e30.t-ID and password=SuperSecret123!';
    const clean = sanitizeErrorMessage(raw);
    expect(clean).not.toContain('SuperSecret123!');
    expect(clean).not.toContain('eyJhbGci');
    expect(clean).toContain('[REDACTED]');
  });

  test('syncMonitoringData persists data and records history in database', async () => {
    const res = await syncMonitoringData({ triggeredBy: 'manual', userId });

    expect(res.status).toBe('SUCCESS');
    expect(res.durationMs).toBeGreaterThanOrEqual(0);
    expect(res.serversInserted).toBeGreaterThanOrEqual(1);
    expect(res.servicesInserted).toBeGreaterThanOrEqual(1);
    expect(res.historyId).toBeTruthy();

    const history = await getSyncHistory({ limit: 5 });
    expect(history.length).toBeGreaterThanOrEqual(1);
    expect(history[0].triggered_by).toBe('manual');
    expect(history[0].status).toBe('SUCCESS');
  });

  test('Subsequent sync updates existing records without duplicate key errors', async () => {
    const res2 = await syncMonitoringData({ triggeredBy: 'manual', userId });
    expect(res2.status).toBe('SUCCESS');

    const serverRows = await query('SELECT count(*) as cnt FROM servers');
    expect(serverRows[0].cnt).toBeLessThanOrEqual(2);
  });

  test('logSyncError logs sanitized errors to sync_error_logs', async () => {
    const errorId = await logSyncError({
      adapter: 'test_adapter',
      errorType: 'UNIT_TEST_ERROR',
      errorMessage: 'Connection failed with password=topsecret123',
    });

    expect(errorId).toBeTruthy();
    const logs = await getSyncErrorLogs({ limit: 5 });
    const log = logs.find((l) => l.id === errorId);
    expect(log).toBeDefined();
    expect(log.error_type).toBe('UNIT_TEST_ERROR');
    expect(log.error_message).not.toContain('topsecret123');
    expect(log.error_message).toContain('[REDACTED]');
  });

  test('POST /api/v1/monitoringSync triggers sync via API with RBAC', async () => {
    const res = await request(app)
      .post('/api/v1/monitoringSync')
      .set('Authorization', `Bearer ${token}`);

    expect(res.statusCode).toBe(200);
    expect(res.body.message).toBe('Synchronization completed');
    expect(res.body.summary.status).toBe('SUCCESS');
    expect(res.body.source).toBe('mock_adapter');
  });

  test('GET /api/v1/monitoringSync/history and /errors return audit records', async () => {
    const histRes = await request(app)
      .get('/api/v1/monitoringSync/history')
      .set('Authorization', `Bearer ${token}`);
    expect(histRes.statusCode).toBe(200);
    expect(Array.isArray(histRes.body.history)).toBe(true);
    expect(histRes.body.history.length).toBeGreaterThanOrEqual(1);

    const errRes = await request(app)
      .get('/api/v1/monitoringSync/errors')
      .set('Authorization', `Bearer ${token}`);
    expect(errRes.statusCode).toBe(200);
    expect(Array.isArray(errRes.body.errors)).toBe(true);
  });

  test('Unauthenticated calls to /api/v1/monitoringSync return 401', async () => {
    const res = await request(app).post('/api/v1/monitoringSync');
    expect(res.statusCode).toBe(401);
  });
});
