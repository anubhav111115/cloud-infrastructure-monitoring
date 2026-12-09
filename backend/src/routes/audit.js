import { Router } from 'express';
import { protect } from '../middleware/auth.js';
import { requirePermission } from '../middleware/authorization.js';
import { query } from '../config/db.js';

const router = Router();
router.use(protect);

router.get('/logs', requirePermission('audit:read'), async (req, res, next) => {
  try {
    let sql = `SELECT l.id, l.user_id, u.email, l.action, l.details, l.ip_address, l.created_at
               FROM activity_logs l
               LEFT JOIN admin_users u ON l.user_id = u.id
               LEFT JOIN roles r ON u.role_id = r.id`;
    if (req.user.role !== 'SUPER_ADMIN') {
      sql += " WHERE (r.name IS NULL OR r.name != 'SUPER_ADMIN')";
    }
    sql += ' ORDER BY l.created_at DESC LIMIT 100';
    const logs = await query(sql);
    res.json({ logs });
  } catch (err) {
    next(err);
  }
});

router.get('/login-attempts', requirePermission('audit:read'), async (req, res, next) => {
  try {
    const attempts = await query(
      'SELECT id, user_id, email, ip_address, attempted_at, success FROM login_attempts ORDER BY attempted_at DESC LIMIT 100'
    );
    res.json({ attempts });
  } catch (err) {
    next(err);
  }
});

export default router;
