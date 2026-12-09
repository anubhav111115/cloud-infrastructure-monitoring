import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { protect } from '../middleware/auth.js';
import { requirePermission } from '../middleware/authorization.js';
import { query } from '../config/db.js';
import { passwordSchema } from '../controllers/authController.js';
import { logAudit } from '../services/auditService.js';

const router = Router();

const createUserSchema = z.object({
  email: z.string().email(),
  password: passwordSchema,
  full_name: z.string().min(2).max(100).optional(),
  role: z.enum(['SUPER_ADMIN', 'ADMIN', 'VIEWER']),
});

const updateUserSchema = z.object({
  full_name: z.string().min(2).max(100).optional(),
  role: z.enum(['SUPER_ADMIN', 'ADMIN', 'VIEWER']).optional(),
});

router.use(protect);

router.get('/', requirePermission('users:read'), async (req, res, next) => {
  try {
    let sql = `SELECT u.id, u.email, u.full_name, r.name AS role, u.is_active,
                      u.email_verified, u.failed_login_attempts, u.locked_until,
                      u.last_login_at, u.created_at
               FROM admin_users u
               JOIN roles r ON u.role_id = r.id`;
    const params = [];
    if (req.user.role !== 'SUPER_ADMIN') {
      sql += " WHERE r.name != 'SUPER_ADMIN'";
    }
    sql += ' ORDER BY u.id ASC';
    const users = await query(sql, params);
    res.json({ users });
  } catch (err) {
    next(err);
  }
});

router.post('/', requirePermission('users:manage_viewer'), async (req, res, next) => {
  const parsed = createUserSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ message: parsed.error.issues?.[0]?.message || parsed.error.errors?.[0]?.message || 'Invalid user payload' });
  }

  const { email, password, full_name, role } = parsed.data;

  // Privilege escalation prevention
  if (role === 'SUPER_ADMIN' && req.user.role !== 'SUPER_ADMIN') {
    return res.status(403).json({ message: 'Forbidden: cannot create SUPER_ADMIN account' });
  }
  if (role === 'ADMIN' && req.user.role !== 'SUPER_ADMIN') {
    return res.status(403).json({ message: 'Forbidden: only SUPER_ADMIN can create ADMIN accounts' });
  }

  try {
    const roles = await query('SELECT id FROM roles WHERE name = ? LIMIT 1', [role]);
    if (!roles.length) {
      return res.status(400).json({ message: 'Invalid role' });
    }

    const passwordHash = await bcrypt.hash(password, 12);
    const result = await query(
      `INSERT INTO admin_users (email, full_name, password_hash, role_id, is_active, email_verified)
       VALUES (?, ?, ?, ?, TRUE, FALSE)`,
      [email.toLowerCase(), full_name || email.split('@')[0], passwordHash, roles[0].id]
    );

    await logAudit({
      userId: req.user.id,
      action: 'USER_CREATED',
      details: { targetUserId: result.insertId, email: email.toLowerCase(), role },
      ipAddress: req.ip,
    });

    res.status(201).json({
      message: 'User created',
      user: { id: result.insertId, email: email.toLowerCase(), full_name: full_name || email.split('@')[0], role, is_active: true },
    });
  } catch (err) {
    if (err.code === 'ER_DUP_ENTRY') {
      return res.status(409).json({ message: 'Email already exists' });
    }
    next(err);
  }
});

router.put('/:id', requirePermission('users:manage_viewer'), async (req, res, next) => {
  const targetId = parseInt(req.params.id, 10);
  if (Number.isNaN(targetId)) return res.status(400).json({ message: 'Invalid user ID' });

  const parsed = updateUserSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ message: parsed.error.issues?.[0]?.message || parsed.error.errors?.[0]?.message || 'Invalid input' });
  }

  try {
    const targets = await query(
      `SELECT u.id, r.name AS role FROM admin_users u JOIN roles r ON u.role_id = r.id WHERE u.id = ? LIMIT 1`,
      [targetId]
    );
    if (!targets.length) return res.status(404).json({ message: 'User not found' });

    const target = targets[0];
    if (target.role === 'SUPER_ADMIN' && req.user.role !== 'SUPER_ADMIN') {
      return res.status(403).json({ message: 'Forbidden: cannot modify SUPER_ADMIN' });
    }
    if (parsed.data.role) {
      if (targetId === req.user.id) {
        return res.status(403).json({ message: 'Forbidden: cannot change your own role' });
      }
      if (parsed.data.role !== 'VIEWER' && req.user.role !== 'SUPER_ADMIN') {
        return res.status(403).json({ message: 'Forbidden: cannot assign ADMIN or SUPER_ADMIN role' });
      }
    }

    let roleId = null;
    if (parsed.data.role) {
      const rRows = await query('SELECT id FROM roles WHERE name = ? LIMIT 1', [parsed.data.role]);
      roleId = rRows[0]?.id;
    }

    await query(
      `UPDATE admin_users
       SET full_name = COALESCE(?, full_name),
           role_id = COALESCE(?, role_id)
       WHERE id = ?`,
      [parsed.data.full_name ?? null, roleId, targetId]
    );

    await logAudit({
      userId: req.user.id,
      action: 'USER_UPDATED',
      details: { targetUserId: targetId, ...parsed.data },
      ipAddress: req.ip,
    });

    res.json({ message: 'User updated' });
  } catch (err) {
    next(err);
  }
});

router.patch('/:id/status', requirePermission('users:manage_viewer'), async (req, res, next) => {
  const targetId = parseInt(req.params.id, 10);
  if (Number.isNaN(targetId)) return res.status(400).json({ message: 'Invalid user ID' });
  if (targetId === req.user.id) {
    return res.status(403).json({ message: 'Forbidden: cannot deactivate your own account' });
  }

  const isActive = Boolean(req.body?.is_active);
  try {
    const targets = await query(
      `SELECT u.id, r.name AS role FROM admin_users u JOIN roles r ON u.role_id = r.id WHERE u.id = ? LIMIT 1`,
      [targetId]
    );
    if (!targets.length) return res.status(404).json({ message: 'User not found' });
    if (targets[0].role === 'SUPER_ADMIN' && req.user.role !== 'SUPER_ADMIN') {
      return res.status(403).json({ message: 'Forbidden: cannot modify SUPER_ADMIN' });
    }

    await query('UPDATE admin_users SET is_active = ? WHERE id = ?', [isActive, targetId]);
    if (!isActive) {
      await query(
        `UPDATE user_sessions SET is_revoked = TRUE, revoked_reason = 'ACCOUNT_DEACTIVATED', revoked_at = NOW()
         WHERE user_id = ? AND is_revoked = FALSE`,
        [targetId]
      );
    }

    await logAudit({
      userId: req.user.id,
      action: isActive ? 'USER_ACTIVATED' : 'USER_DEACTIVATED',
      details: { targetUserId: targetId },
      ipAddress: req.ip,
    });

    res.json({ message: `User ${isActive ? 'activated' : 'deactivated'}` });
  } catch (err) {
    next(err);
  }
});

router.post('/:id/unlock', requirePermission('users:manage_viewer'), async (req, res, next) => {
  const targetId = parseInt(req.params.id, 10);
  if (Number.isNaN(targetId)) return res.status(400).json({ message: 'Invalid user ID' });

  try {
    await query('UPDATE admin_users SET failed_login_attempts = 0, locked_until = NULL WHERE id = ?', [targetId]);
    await logAudit({ userId: req.user.id, action: 'USER_UNLOCKED', details: { targetUserId: targetId }, ipAddress: req.ip });
    res.json({ message: 'User unlocked' });
  } catch (err) {
    next(err);
  }
});

router.delete('/:id', requirePermission('users:manage_super'), async (req, res, next) => {
  const targetId = parseInt(req.params.id, 10);
  if (Number.isNaN(targetId)) return res.status(400).json({ message: 'Invalid user ID' });
  if (targetId === req.user.id) {
    return res.status(403).json({ message: 'Forbidden: cannot delete your own account' });
  }

  try {
    const result = await query('DELETE FROM admin_users WHERE id = ?', [targetId]);
    if (result.affectedRows === 0) return res.status(404).json({ message: 'User not found' });
    await logAudit({ userId: req.user.id, action: 'USER_DELETED', details: { targetUserId: targetId }, ipAddress: req.ip });
    res.json({ message: 'User deleted' });
  } catch (err) {
    next(err);
  }
});

export default router;
