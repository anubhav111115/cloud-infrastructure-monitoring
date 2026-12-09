import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { query, withTransaction } from '../config/db.js';
import { logAudit } from '../services/auditService.js';

const BCRYPT_ROUNDS = 12;
const MAX_FAILED_ATTEMPTS = 5;
const LOCKOUT_MINUTES = 15;

export const passwordSchema = z
  .string()
  .min(10, 'Password must be at least 10 characters')
  .regex(/[A-Z]/, 'Password must contain at least one uppercase letter')
  .regex(/[a-z]/, 'Password must contain at least one lowercase letter')
  .regex(/[0-9]/, 'Password must contain at least one digit')
  .regex(/[!@#$%^&*()_+\-=[\]{};':"\\|,.<>/?]/, 'Password must contain at least one special character');

const setupSchema = z.object({
  email: z.string().email(),
  password: passwordSchema,
  full_name: z.string().min(2).max(100).optional(),
});

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

const changePasswordSchema = z.object({
  currentPassword: z.string().min(1),
  newPassword: passwordSchema,
});

const resetPasswordSchema = z.object({
  token: z.string().min(10),
  password: passwordSchema,
});

function sha256(value) {
  return crypto.createHash('sha256').update(value).digest('hex');
}

function signAccessToken(user) {
  return jwt.sign(
    { sub: user.id, role: user.role },
    process.env.JWT_ACCESS_SECRET,
    { expiresIn: '15m' }
  );
}

function signRefreshToken(userId, familyId) {
  return jwt.sign(
    { sub: userId, fid: familyId, jti: crypto.randomUUID() },
    process.env.JWT_REFRESH_SECRET,
    { expiresIn: '7d' }
  );
}

function setRefreshCookie(res, token) {
  res.cookie('refreshToken', token, {
    httpOnly: true,
    sameSite: 'strict',
    secure: process.env.NODE_ENV === 'production',
    path: '/api/v1/auth',
    maxAge: 7 * 24 * 60 * 60 * 1000,
  });
}

function clearRefreshCookie(res) {
  res.clearCookie('refreshToken', {
    httpOnly: true,
    sameSite: 'strict',
    secure: process.env.NODE_ENV === 'production',
    path: '/api/v1/auth',
  });
}

function getClientIp(req) {
  return req.ip || req.headers['x-forwarded-for'] || '127.0.0.1';
}

export const setupStatus = async (req, res, next) => {
  try {
    const rows = await query(
      `SELECT COUNT(*) AS cnt
       FROM admin_users u
       JOIN roles r ON u.role_id = r.id
       WHERE r.name = 'SUPER_ADMIN'`
    );
    res.json({ isInitialized: Number(rows[0].cnt) > 0 });
  } catch (err) {
    next(err);
  }
};

export const setup = async (req, res, next) => {
  const parsed = setupSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ message: parsed.error.issues?.[0]?.message || parsed.error.errors?.[0]?.message || 'Invalid input' });
  }

  const { email, password, full_name } = parsed.data;
  const ip = getClientIp(req);

  try {
    const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);

    const createdUserId = await withTransaction(async (conn) => {
      await conn.query("SELECT GET_LOCK('cloudops_super_admin_setup', 10)");
      try {
        const [existing] = await conn.query(
          `SELECT u.id FROM admin_users u
           JOIN roles r ON u.role_id = r.id
           WHERE r.name = 'SUPER_ADMIN'
           FOR UPDATE`
        );
        if (existing.length > 0) {
          const err = new Error('System already initialized');
          err.status = 403;
          throw err;
        }

        const [roles] = await conn.query("SELECT id FROM roles WHERE name = 'SUPER_ADMIN' LIMIT 1");
        if (!roles.length) {
          const err = new Error('SUPER_ADMIN role not seeded');
          err.status = 500;
          throw err;
        }

        const [result] = await conn.execute(
          `INSERT INTO admin_users (email, full_name, password_hash, role_id, is_active, email_verified)
           VALUES (?, ?, ?, ?, TRUE, TRUE)`,
          [email.toLowerCase(), full_name || 'Super Admin', passwordHash, roles[0].id]
        );
        return result.insertId;
      } finally {
        await conn.query("SELECT RELEASE_LOCK('cloudops_super_admin_setup')");
      }
    });

    await logAudit({
      userId: createdUserId,
      action: 'SUPER_ADMIN_INITIALIZED',
      details: { email: email.toLowerCase() },
      ipAddress: ip,
    });

    return res.status(201).json({ message: 'Super Admin initialized successfully', userId: createdUserId });
  } catch (err) {
    if (err.code === 'ER_DUP_ENTRY') {
      return res.status(409).json({ message: 'Email already exists' });
    }
    return next(err);
  }
};

export const login = async (req, res, next) => {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ message: 'Valid email and password are required' });
  }

  const email = parsed.data.email.toLowerCase();
  const { password } = parsed.data;
  const ip = getClientIp(req);
  const userAgent = (req.headers['user-agent'] || 'unknown').slice(0, 255);

  try {
    const users = await query(
      `SELECT u.id, u.email, u.full_name, u.password_hash, u.role_id, r.name AS role,
              u.is_active, u.email_verified, u.failed_login_attempts, u.locked_until,
              (u.locked_until IS NOT NULL AND u.locked_until > NOW()) AS is_currently_locked
       FROM admin_users u
       JOIN roles r ON u.role_id = r.id
       WHERE u.email = ? LIMIT 1`,
      [email]
    );

    if (!users.length) {
      await query(
        'INSERT INTO login_attempts (user_id, email, ip_address, success) VALUES (NULL, ?, ?, FALSE)',
        [email, ip]
      );
      return res.status(401).json({ message: 'Invalid credentials' });
    }

    const user = users[0];

    if (!user.is_active) {
      await query(
        'INSERT INTO login_attempts (user_id, email, ip_address, success) VALUES (?, ?, ?, FALSE)',
        [user.id, email, ip]
      );
      return res.status(403).json({ message: 'Account is deactivated' });
    }

    if (user.is_currently_locked) {
      await query(
        'INSERT INTO login_attempts (user_id, email, ip_address, success) VALUES (?, ?, ?, FALSE)',
        [user.id, email, ip]
      );
      return res.status(423).json({
        message: 'Account temporarily locked due to too many failed login attempts',
        lockedUntil: user.locked_until,
      });
    }

    const match = await bcrypt.compare(password, user.password_hash);
    if (!match) {
      const nextAttempts = (user.failed_login_attempts || 0) + 1;
      const shouldLock = nextAttempts >= MAX_FAILED_ATTEMPTS;

      await query(
        `UPDATE admin_users
         SET failed_login_attempts = ?,
             locked_until = ${shouldLock ? `DATE_ADD(NOW(), INTERVAL ${LOCKOUT_MINUTES} MINUTE)` : 'NULL'}
         WHERE id = ?`,
        [nextAttempts, user.id]
      );

      await query(
        'INSERT INTO login_attempts (user_id, email, ip_address, success) VALUES (?, ?, ?, FALSE)',
        [user.id, email, ip]
      );

      if (shouldLock) {
        await logAudit({
          userId: user.id,
          action: 'ACCOUNT_LOCKED',
          details: { reason: 'MAX_FAILED_ATTEMPTS', attempts: nextAttempts },
          ipAddress: ip,
        });
        return res.status(423).json({
          message: `Account locked for ${LOCKOUT_MINUTES} minutes due to multiple failed login attempts`,
        });
      }

      return res.status(401).json({ message: 'Invalid credentials' });
    }

    const familyId = crypto.randomUUID();
    const accessToken = signAccessToken(user);
    const refreshToken = signRefreshToken(user.id, familyId);
    const refreshHash = sha256(refreshToken);

    await withTransaction(async (conn) => {
      await conn.execute(
        `UPDATE admin_users
         SET failed_login_attempts = 0, locked_until = NULL, last_login_at = NOW(), last_login_ip = ?
         WHERE id = ?`,
        [ip, user.id]
      );

      await conn.execute(
        `INSERT INTO user_sessions (user_id, session_family_id, refresh_token_hash, user_agent, ip_address, expires_at)
         VALUES (?, ?, ?, ?, ?, DATE_ADD(NOW(), INTERVAL 7 DAY))`,
        [user.id, familyId, refreshHash, userAgent, ip]
      );

      await conn.execute(
        'INSERT INTO login_attempts (user_id, email, ip_address, success) VALUES (?, ?, ?, TRUE)',
        [user.id, email, ip]
      );
    });

    await logAudit({
      userId: user.id,
      action: 'LOGIN_SUCCESS',
      details: { email },
      ipAddress: ip,
    });

    setRefreshCookie(res, refreshToken);
    return res.json({
      accessToken,
      user: {
        id: user.id,
        email: user.email,
        full_name: user.full_name,
        role: user.role,
        email_verified: Boolean(user.email_verified),
      },
    });
  } catch (err) {
    return next(err);
  }
};

export const refresh = async (req, res, next) => {
  const token = req.cookies?.refreshToken;
  if (!token) {
    return res.status(401).json({ message: 'Refresh token missing' });
  }

  let payload;
  try {
    payload = jwt.verify(token, process.env.JWT_REFRESH_SECRET);
  } catch {
    clearRefreshCookie(res);
    return res.status(401).json({ message: 'Invalid refresh token' });
  }

  const tokenHash = sha256(token);
  const ip = getClientIp(req);
  const userAgent = (req.headers['user-agent'] || 'unknown').slice(0, 255);

  try {
    const result = await withTransaction(async (conn) => {
      const [sessions] = await conn.execute(
        `SELECT s.id, s.user_id, s.session_family_id, s.expires_at, (s.expires_at <= NOW()) AS is_expired, s.is_revoked,
                u.email, u.full_name, u.is_active, r.name AS role
         FROM user_sessions s
         JOIN admin_users u ON s.user_id = u.id
         JOIN roles r ON u.role_id = r.id
         WHERE s.refresh_token_hash = ?
         LIMIT 1
         FOR UPDATE`,
        [tokenHash]
      );

      if (!sessions.length) {
        return { status: 401, message: 'Session not found' };
      }

      const session = sessions[0];

      if (session.is_revoked) {
        if (session.session_family_id) {
          await conn.execute(
            `UPDATE user_sessions
             SET is_revoked = TRUE, revoked_reason = 'TOKEN_REUSE_DETECTED', revoked_at = NOW()
             WHERE session_family_id = ? AND is_revoked = FALSE`,
            [session.session_family_id]
          );
        }
        await conn.execute(
          'INSERT INTO activity_logs (user_id, action, details, ip_address) VALUES (?, ?, ?, ?)',
          [
            session.user_id,
            'TOKEN_REUSE_DETECTED',
            JSON.stringify({ sessionId: session.id, familyId: session.session_family_id }),
            ip,
          ]
        );
        return { status: 401, message: 'Refresh token reuse detected; session family revoked' };
      }

      if (!session.is_active) {
        return { status: 401, message: 'Account inactive' };
      }

      if (session.is_expired) {
        await conn.execute(
          `UPDATE user_sessions
           SET is_revoked = TRUE, revoked_reason = 'EXPIRED', revoked_at = NOW()
           WHERE id = ?`,
          [session.id]
        );
        return { status: 401, message: 'Refresh token expired' };
      }

      await conn.execute(
        `UPDATE user_sessions
         SET is_revoked = TRUE, revoked_reason = 'TOKEN_ROTATION', revoked_at = NOW()
         WHERE id = ?`,
        [session.id]
      );

      const familyId = session.session_family_id || payload.fid || crypto.randomUUID();
      const newRefreshToken = signRefreshToken(session.user_id, familyId);
      const newRefreshHash = sha256(newRefreshToken);
      const newAccessToken = signAccessToken({ id: session.user_id, role: session.role });

      await conn.execute(
        `INSERT INTO user_sessions (user_id, session_family_id, refresh_token_hash, user_agent, ip_address, expires_at)
         VALUES (?, ?, ?, ?, ?, DATE_ADD(NOW(), INTERVAL 7 DAY))`,
        [session.user_id, familyId, newRefreshHash, userAgent, ip]
      );

      return { status: 200, accessToken: newAccessToken, refreshToken: newRefreshToken };
    });

    if (result.status !== 200) {
      clearRefreshCookie(res);
      return res.status(result.status).json({ message: result.message });
    }

    setRefreshCookie(res, result.refreshToken);
    return res.json({ accessToken: result.accessToken });
  } catch (err) {
    return next(err);
  }
};

export const logout = async (req, res, next) => {
  const token = req.cookies?.refreshToken;
  const ip = getClientIp(req);
  try {
    if (token) {
      const tokenHash = sha256(token);
      await query(
        `UPDATE user_sessions
         SET is_revoked = TRUE, revoked_reason = 'USER_LOGOUT', revoked_at = NOW()
         WHERE refresh_token_hash = ? AND is_revoked = FALSE`,
        [tokenHash]
      );
    }
    if (req.user) {
      await logAudit({ userId: req.user.id, action: 'LOGOUT', details: null, ipAddress: ip });
    }
    clearRefreshCookie(res);
    return res.json({ message: 'Logged out' });
  } catch (err) {
    return next(err);
  }
};

export const logoutAll = async (req, res, next) => {
  const ip = getClientIp(req);
  try {
    await query(
      `UPDATE user_sessions
       SET is_revoked = TRUE, revoked_reason = 'ALL_DEVICES_LOGOUT', revoked_at = NOW()
       WHERE user_id = ? AND is_revoked = FALSE`,
      [req.user.id]
    );
    await logAudit({ userId: req.user.id, action: 'LOGOUT_ALL_DEVICES', details: null, ipAddress: ip });
    clearRefreshCookie(res);
    return res.json({ message: 'All sessions revoked' });
  } catch (err) {
    return next(err);
  }
};

export const me = async (req, res, next) => {
  try {
    const perms = await query(
      `SELECT p.key_name
       FROM role_permissions rp
       JOIN permissions p ON rp.permission_id = p.id
       WHERE rp.role_id = ?`,
      [req.user.role_id]
    );
    res.json({
      user: {
        id: req.user.id,
        email: req.user.email,
        full_name: req.user.full_name,
        role: req.user.role,
        email_verified: Boolean(req.user.email_verified),
        last_login_at: req.user.last_login_at,
        last_login_ip: req.user.last_login_ip,
      },
      permissions: perms.map((p) => p.key_name),
    });
  } catch (err) {
    next(err);
  }
};

export const changePassword = async (req, res, next) => {
  const parsed = changePasswordSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ message: parsed.error.issues?.[0]?.message || parsed.error.errors?.[0]?.message || 'Invalid password input' });
  }

  const { currentPassword, newPassword } = parsed.data;
  const ip = getClientIp(req);

  try {
    const rows = await query('SELECT password_hash FROM admin_users WHERE id = ? LIMIT 1', [req.user.id]);
    if (!rows.length) return res.status(404).json({ message: 'User not found' });

    const match = await bcrypt.compare(currentPassword, rows[0].password_hash);
    if (!match) {
      return res.status(401).json({ message: 'Current password is incorrect' });
    }

    const newHash = await bcrypt.hash(newPassword, BCRYPT_ROUNDS);
    await withTransaction(async (conn) => {
      await conn.execute('UPDATE admin_users SET password_hash = ? WHERE id = ?', [newHash, req.user.id]);
      await conn.execute(
        `UPDATE user_sessions
         SET is_revoked = TRUE, revoked_reason = 'PASSWORD_CHANGED', revoked_at = NOW()
         WHERE user_id = ? AND is_revoked = FALSE`,
        [req.user.id]
      );
    });

    await logAudit({ userId: req.user.id, action: 'PASSWORD_CHANGED', details: null, ipAddress: ip });
    clearRefreshCookie(res);
    return res.json({ message: 'Password updated successfully' });
  } catch (err) {
    return next(err);
  }
};

export const forgotPassword = async (req, res, next) => {
  const email = typeof req.body?.email === 'string' ? req.body.email.toLowerCase().trim() : '';
  const ip = getClientIp(req);

  if (!email) {
    return res.status(400).json({ message: 'Email is required' });
  }

  try {
    const users = await query('SELECT id FROM admin_users WHERE email = ? AND is_active = TRUE LIMIT 1', [email]);
    if (users.length > 0) {
      const rawToken = crypto.randomBytes(32).toString('hex');
      const tokenHash = sha256(rawToken);
      await query(
        `INSERT INTO password_reset_tokens (user_id, token_hash, expires_at)
         VALUES (?, ?, DATE_ADD(NOW(), INTERVAL 1 HOUR))`,
        [users[0].id, tokenHash]
      );
      await logAudit({ userId: users[0].id, action: 'PASSWORD_RESET_REQUESTED', details: { email }, ipAddress: ip });
    }

    return res.json({ message: 'If the email exists, a reset link has been sent' });
  } catch (err) {
    return next(err);
  }
};

export const resetPassword = async (req, res, next) => {
  const parsed = resetPasswordSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ message: parsed.error.issues?.[0]?.message || parsed.error.errors?.[0]?.message || 'Invalid input' });
  }

  const { token, password } = parsed.data;
  const tokenHash = sha256(token);
  const ip = getClientIp(req);

  try {
    const newHash = await bcrypt.hash(password, BCRYPT_ROUNDS);
    const userId = await withTransaction(async (conn) => {
      const [rows] = await conn.execute(
        `SELECT id, user_id, (expires_at <= NOW()) AS is_expired, used
         FROM password_reset_tokens
         WHERE token_hash = ? LIMIT 1 FOR UPDATE`,
        [tokenHash]
      );
      if (!rows.length || rows[0].used || rows[0].is_expired) {
        const err = new Error('Invalid or expired reset token');
        err.status = 400;
        throw err;
      }

      await conn.execute('UPDATE password_reset_tokens SET used = TRUE WHERE id = ?', [rows[0].id]);
      await conn.execute(
        'UPDATE admin_users SET password_hash = ?, failed_login_attempts = 0, locked_until = NULL WHERE id = ?',
        [newHash, rows[0].user_id]
      );
      await conn.execute(
        `UPDATE user_sessions
         SET is_revoked = TRUE, revoked_reason = 'PASSWORD_RESET', revoked_at = NOW()
         WHERE user_id = ? AND is_revoked = FALSE`,
        [rows[0].user_id]
      );
      return rows[0].user_id;
    });

    await logAudit({ userId, action: 'PASSWORD_RESET_COMPLETED', details: null, ipAddress: ip });
    return res.json({ message: 'Password has been reset' });
  } catch (err) {
    return next(err);
  }
};

export const verifyEmail = async (req, res, next) => {
  const token = typeof req.body?.token === 'string' ? req.body.token.trim() : '';
  if (!token) {
    return res.status(400).json({ message: 'Verification token is required' });
  }
  const tokenHash = sha256(token);
  const ip = getClientIp(req);

  try {
    const userId = await withTransaction(async (conn) => {
      const [rows] = await conn.execute(
        `SELECT id, user_id, (expires_at <= NOW()) AS is_expired, used
         FROM email_verification_tokens
         WHERE token_hash = ? LIMIT 1 FOR UPDATE`,
        [tokenHash]
      );
      if (!rows.length || rows[0].used || rows[0].is_expired) {
        const err = new Error('Invalid or expired verification token');
        err.status = 400;
        throw err;
      }
      await conn.execute('UPDATE email_verification_tokens SET used = TRUE WHERE id = ?', [rows[0].id]);
      await conn.execute('UPDATE admin_users SET email_verified = TRUE WHERE id = ?', [rows[0].user_id]);
      return rows[0].user_id;
    });

    await logAudit({ userId, action: 'EMAIL_VERIFIED', details: null, ipAddress: ip });
    return res.json({ message: 'Email verified' });
  } catch (err) {
    return next(err);
  }
};

export const resendVerification = async (req, res, next) => {
  const email = typeof req.body?.email === 'string' ? req.body.email.toLowerCase().trim() : '';
  if (!email) {
    return res.status(400).json({ message: 'Email is required' });
  }

  try {
    const users = await query('SELECT id, email_verified FROM admin_users WHERE email = ? LIMIT 1', [email]);
    if (users.length > 0 && !users[0].email_verified) {
      const rawToken = crypto.randomBytes(32).toString('hex');
      const tokenHash = sha256(rawToken);
      await query(
        `INSERT INTO email_verification_tokens (user_id, token_hash, expires_at)
         VALUES (?, ?, DATE_ADD(NOW(), INTERVAL 24 HOUR))`,
        [users[0].id, tokenHash]
      );
    }
    return res.json({ message: 'If the email is unverified, a verification link has been sent' });
  } catch (err) {
    return next(err);
  }
};
