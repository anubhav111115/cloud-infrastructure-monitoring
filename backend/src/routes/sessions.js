import { Router } from 'express';
import { protect } from '../middleware/auth.js';
import { query } from '../config/db.js';
import { logAudit } from '../services/auditService.js';

const router = Router();
router.use(protect);

router.get('/', async (req, res, next) => {
  try {
    let sql = `SELECT s.id, s.user_id, u.email, r.name AS role, s.user_agent, s.ip_address,
                      s.expires_at, s.is_revoked, s.revoked_reason, s.created_at
               FROM user_sessions s
               JOIN admin_users u ON s.user_id = u.id
               JOIN roles r ON u.role_id = r.id`;
    const params = [];
    if (req.user.role !== 'SUPER_ADMIN') {
      sql += ' WHERE s.user_id = ?';
      params.push(req.user.id);
    }
    sql += ' ORDER BY s.created_at DESC LIMIT 100';
    const sessions = await query(sql, params);
    res.json({ sessions });
  } catch (err) {
    next(err);
  }
});

router.delete('/:id', async (req, res, next) => {
  const sessionId = parseInt(req.params.id, 10);
  if (Number.isNaN(sessionId)) return res.status(400).json({ message: 'Invalid session ID' });

  try {
    const rows = await query('SELECT id, user_id FROM user_sessions WHERE id = ? LIMIT 1', [sessionId]);
    if (!rows.length) return res.status(404).json({ message: 'Session not found' });

    const isOwner = rows[0].user_id === req.user.id;
    if (!isOwner && req.user.role !== 'SUPER_ADMIN') {
      return res.status(403).json({ message: 'Forbidden: cannot revoke another user session' });
    }

    await query(
      `UPDATE user_sessions SET is_revoked = TRUE, revoked_reason = 'MANUAL_REVOKE', revoked_at = NOW()
       WHERE id = ?`,
      [sessionId]
    );

    await logAudit({
      userId: req.user.id,
      action: 'SESSION_REVOKED',
      details: { sessionId, targetUserId: rows[0].user_id },
      ipAddress: req.ip,
    });

    res.json({ message: 'Session revoked' });
  } catch (err) {
    next(err);
  }
});

export default router;
