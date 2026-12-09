import crypto from 'crypto';
import request from 'supertest';
import app from '../src/index.js';
import { query, closePool } from '../src/config/db.js';

const SUPER_EMAIL = 'superadmin.test@cloudops.local';
const STRONG_PASS = 'CloudOps!2026#Secure';
const NEW_PASS = 'CloudOps!2026#Rotated';

function extractRefreshCookie(res) {
  const cookies = res.headers['set-cookie'] || [];
  const raw = cookies.find((c) => c.startsWith('refreshToken='));
  return raw ? raw.split(';')[0] : null;
}

describe('Authentication & Security Acceptance Tests', () => {
  beforeAll(async () => {
    await query('DELETE FROM activity_logs');
    await query('DELETE FROM login_attempts');
    await query('DELETE FROM user_sessions');
    await query('DELETE FROM password_reset_tokens');
    await query('DELETE FROM email_verification_tokens');
    await query('DELETE FROM admin_users');
  });

  afterAll(async () => {
    await query('DELETE FROM activity_logs');
    await query('DELETE FROM login_attempts');
    await query('DELETE FROM user_sessions');
    await query('DELETE FROM password_reset_tokens');
    await query('DELETE FROM email_verification_tokens');
    await query('DELETE FROM admin_users');
    await closePool();
  });

  test('GET /api/v1/auth/setup-status returns false before setup', async () => {
    const res = await request(app).get('/api/v1/auth/setup-status');
    expect(res.statusCode).toBe(200);
    expect(res.body).toEqual({ isInitialized: false });
  });

  test('POST /api/v1/auth/setup rejects weak password', async () => {
    const res = await request(app)
      .post('/api/v1/auth/setup')
      .send({ email: SUPER_EMAIL, password: 'weak', full_name: 'Test Super' });
    expect(res.statusCode).toBe(400);
  });

  test('Concurrent POST /api/v1/auth/setup allows only one Super Admin', async () => {
    const [r1, r2] = await Promise.all([
      request(app).post('/api/v1/auth/setup').send({ email: SUPER_EMAIL, password: STRONG_PASS, full_name: 'Test Super' }),
      request(app).post('/api/v1/auth/setup').send({ email: 'race@cloudops.local', password: STRONG_PASS, full_name: 'Race Admin' }),
    ]);

    const statuses = [r1.statusCode, r2.statusCode].sort();
    expect(statuses).toEqual([201, 403]);

    const rows = await query(
      "SELECT u.id FROM admin_users u JOIN roles r ON u.role_id = r.id WHERE r.name = 'SUPER_ADMIN'"
    );
    expect(rows.length).toBe(1);
  });

  test('GET /api/v1/auth/setup-status returns true after setup', async () => {
    const res = await request(app).get('/api/v1/auth/setup-status');
    expect(res.statusCode).toBe(200);
    expect(res.body).toEqual({ isInitialized: true });
  });

  test('Login with invalid credentials returns 401 and logs attempt', async () => {
    const res = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: SUPER_EMAIL, password: 'WrongPassword1!' });
    expect(res.statusCode).toBe(401);

    const attempts = await query('SELECT success FROM login_attempts WHERE email = ? ORDER BY id DESC LIMIT 1', [SUPER_EMAIL]);
    expect(attempts.length).toBe(1);
    expect(attempts[0].success).toBe(0);
  });

  test('Login with valid credentials returns accessToken and HttpOnly refresh cookie', async () => {
    const res = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: SUPER_EMAIL, password: STRONG_PASS });
    expect(res.statusCode).toBe(200);
    expect(res.body.accessToken).toBeTruthy();
    expect(res.body.user.role).toBe('SUPER_ADMIN');
    const cookie = extractRefreshCookie(res);
    expect(cookie).toBeTruthy();
  });

  test('GET /api/v1/auth/me returns authenticated user and permissions', async () => {
    const loginRes = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: SUPER_EMAIL, password: STRONG_PASS });
    const res = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${loginRes.body.accessToken}`);
    expect(res.statusCode).toBe(200);
    expect(res.body.user.email).toBe(SUPER_EMAIL);
    expect(res.body.permissions).toContain('users:manage_super');
  });

  test('Refresh token rotation and reuse detection revokes entire token family', async () => {
    const loginRes = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: SUPER_EMAIL, password: STRONG_PASS });
    const oldCookie = extractRefreshCookie(loginRes);

    // First rotation succeeds
    const refresh1 = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Cookie', oldCookie);
    expect(refresh1.statusCode).toBe(200);
    expect(refresh1.body.accessToken).toBeTruthy();
    const newCookie = extractRefreshCookie(refresh1);
    expect(newCookie).toBeTruthy();
    expect(newCookie).not.toBe(oldCookie);

    // Reuse of old rotated token triggers reuse detection
    const reuseRes = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Cookie', oldCookie);
    expect(reuseRes.statusCode).toBe(401);

    // New token in same family must also now be revoked!
    const followUpRes = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Cookie', newCookie);
    expect(followUpRes.statusCode).toBe(401);

    const audit = await query("SELECT action FROM activity_logs WHERE action = 'TOKEN_REUSE_DETECTED'");
    expect(audit.length).toBeGreaterThanOrEqual(1);
  });

  test('CSRF middleware blocks mismatched Origin on state-changing requests', async () => {
    const res = await request(app)
      .post('/api/v1/auth/logout')
      .set('Origin', 'http://evil-site.example');
    expect(res.statusCode).toBe(403);
  });

  test('Account lockout triggers HTTP 423 after 5 failed attempts', async () => {
    for (let i = 0; i < 4; i++) {
      const r = await request(app)
        .post('/api/v1/auth/login')
        .send({ email: SUPER_EMAIL, password: 'WrongPassword1!' });
      expect(r.statusCode).toBe(401);
    }
    const fifth = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: SUPER_EMAIL, password: 'WrongPassword1!' });
    expect(fifth.statusCode).toBe(423);

    // Even valid password is blocked while locked
    const validWhileLocked = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: SUPER_EMAIL, password: STRONG_PASS });
    expect(validWhileLocked.statusCode).toBe(423);

    // Clear lock for subsequent tests
    await query('UPDATE admin_users SET failed_login_attempts = 0, locked_until = NULL WHERE email = ?', [SUPER_EMAIL]);
  });

  test('Change password updates hash and revokes sessions', async () => {
    const loginRes = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: SUPER_EMAIL, password: STRONG_PASS });
    const cookie = extractRefreshCookie(loginRes);

    const changeRes = await request(app)
      .put('/api/v1/auth/change-password')
      .set('Authorization', `Bearer ${loginRes.body.accessToken}`)
      .send({ currentPassword: STRONG_PASS, newPassword: NEW_PASS });
    expect(changeRes.statusCode).toBe(200);

    // Old refresh token is revoked
    const refreshRes = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Cookie', cookie);
    expect(refreshRes.statusCode).toBe(401);

    // Login with new password succeeds
    const loginNew = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: SUPER_EMAIL, password: NEW_PASS });
    expect(loginNew.statusCode).toBe(200);
  });

  test('Forgot-password & reset-password flow', async () => {
    const forgotRes = await request(app)
      .post('/api/v1/auth/forgot-password')
      .send({ email: SUPER_EMAIL });
    expect(forgotRes.statusCode).toBe(200);

    // Simulate token issuance in DB to test reset endpoint
    const users = await query('SELECT id FROM admin_users WHERE email = ?', [SUPER_EMAIL]);
    const rawToken = crypto.randomBytes(32).toString('hex');
    const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
    await query(
      'INSERT INTO password_reset_tokens (user_id, token_hash, expires_at) VALUES (?, ?, DATE_ADD(NOW(), INTERVAL 1 HOUR))',
      [users[0].id, tokenHash]
    );

    const resetRes = await request(app)
      .post('/api/v1/auth/reset-password')
      .send({ token: rawToken, password: STRONG_PASS });
    expect(resetRes.statusCode).toBe(200);

    const loginAfterReset = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: SUPER_EMAIL, password: STRONG_PASS });
    expect(loginAfterReset.statusCode).toBe(200);
  });

  test('Logout revokes session and clears cookie', async () => {
    const loginRes = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: SUPER_EMAIL, password: STRONG_PASS });
    const cookie = extractRefreshCookie(loginRes);

    const logoutRes = await request(app)
      .post('/api/v1/auth/logout')
      .set('Authorization', `Bearer ${loginRes.body.accessToken}`)
      .set('Cookie', cookie);
    expect(logoutRes.statusCode).toBe(200);

    const refreshRes = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Cookie', cookie);
    expect(refreshRes.statusCode).toBe(401);
  });
});
