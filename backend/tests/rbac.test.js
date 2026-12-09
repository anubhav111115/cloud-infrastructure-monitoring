import request from 'supertest';
import app from '../src/index.js';
import { query, closePool } from '../src/config/db.js';

const PASS = 'CloudOps!2026#Rbac';
const SUPER_EMAIL = 'rbac.super@cloudops.local';
const ADMIN_EMAIL = 'rbac.admin@cloudops.local';
const VIEWER_EMAIL = 'rbac.viewer@cloudops.local';

describe('RBAC & Privilege Escalation Acceptance Tests', () => {
  let superToken;
  let adminToken;
  let viewerToken;
  let viewerId;

  beforeAll(async () => {
    await query('DELETE FROM activity_logs');
    await query('DELETE FROM login_attempts');
    await query('DELETE FROM user_sessions');
    await query('DELETE FROM admin_users');

    await request(app).post('/api/v1/auth/setup').send({
      email: SUPER_EMAIL,
      password: PASS,
      full_name: 'RBAC Super',
    });

    const superLogin = await request(app).post('/api/v1/auth/login').send({ email: SUPER_EMAIL, password: PASS });
    superToken = superLogin.body.accessToken;

    await request(app)
      .post('/api/v1/users')
      .set('Authorization', `Bearer ${superToken}`)
      .send({ email: ADMIN_EMAIL, password: PASS, full_name: 'RBAC Admin', role: 'ADMIN' });

    const viewerRes = await request(app)
      .post('/api/v1/users')
      .set('Authorization', `Bearer ${superToken}`)
      .send({ email: VIEWER_EMAIL, password: PASS, full_name: 'RBAC Viewer', role: 'VIEWER' });
    viewerId = viewerRes.body.user.id;

    const adminLogin = await request(app).post('/api/v1/auth/login').send({ email: ADMIN_EMAIL, password: PASS });
    adminToken = adminLogin.body.accessToken;

    const viewerLogin = await request(app).post('/api/v1/auth/login').send({ email: VIEWER_EMAIL, password: PASS });
    viewerToken = viewerLogin.body.accessToken;
  });

  afterAll(async () => {
    await query('DELETE FROM activity_logs');
    await query('DELETE FROM login_attempts');
    await query('DELETE FROM user_sessions');
    await query('DELETE FROM admin_users');
    await closePool();
  });

  test('Unauthenticated requests to protected routes return 401', async () => {
    const res = await request(app).get('/api/v1/users');
    expect(res.statusCode).toBe(401);
  });

  test('SUPER_ADMIN can list all users including SUPER_ADMIN', async () => {
    const res = await request(app).get('/api/v1/users').set('Authorization', `Bearer ${superToken}`);
    expect(res.statusCode).toBe(200);
    expect(res.body.users.some((u) => u.role === 'SUPER_ADMIN')).toBe(true);
  });

  test('ADMIN cannot create SUPER_ADMIN or ADMIN accounts (403)', async () => {
    const resSuper = await request(app)
      .post('/api/v1/users')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ email: 'esc.super@cloudops.local', password: PASS, role: 'SUPER_ADMIN' });
    expect(resSuper.statusCode).toBe(403);

    const resAdmin = await request(app)
      .post('/api/v1/users')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ email: 'esc.admin@cloudops.local', password: PASS, role: 'ADMIN' });
    expect(resAdmin.statusCode).toBe(403);
  });

  test('ADMIN can create VIEWER account and view audit logs', async () => {
    const res = await request(app)
      .post('/api/v1/users')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ email: 'created.viewer@cloudops.local', password: PASS, role: 'VIEWER' });
    expect(res.statusCode).toBe(201);

    const auditRes = await request(app).get('/api/v1/audit/logs').set('Authorization', `Bearer ${adminToken}`);
    expect(auditRes.statusCode).toBe(200);
  });

  test('VIEWER has read-only access and is blocked from write/admin endpoints (403)', async () => {
    const srvRes = await request(app).get('/api/v1/servers').set('Authorization', `Bearer ${viewerToken}`);
    expect(srvRes.statusCode).toBe(200);

    const usersRes = await request(app).get('/api/v1/users').set('Authorization', `Bearer ${viewerToken}`);
    expect(usersRes.statusCode).toBe(403);

    const forceCheck = await request(app)
      .post('/api/v1/services/1/force-check')
      .set('Authorization', `Bearer ${viewerToken}`);
    expect(forceCheck.statusCode).toBe(403);

    const resolveInc = await request(app)
      .put('/api/v1/incidents/1/resolve')
      .set('Authorization', `Bearer ${viewerToken}`)
      .send({ notes: 'Should fail' });
    expect(resolveInc.statusCode).toBe(403);
  });

  test('Only SUPER_ADMIN can delete users', async () => {
    const adminDel = await request(app)
      .delete(`/api/v1/users/${viewerId}`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(adminDel.statusCode).toBe(403);

    const superDel = await request(app)
      .delete(`/api/v1/users/${viewerId}`)
      .set('Authorization', `Bearer ${superToken}`);
    expect(superDel.statusCode).toBe(200);
  });
});
