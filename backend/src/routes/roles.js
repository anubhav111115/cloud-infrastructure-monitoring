import { Router } from 'express';
import { protect } from '../middleware/auth.js';
import { requirePermission } from '../middleware/authorization.js';
import { query } from '../config/db.js';

const router = Router();
router.use(protect);

router.get('/', requirePermission('users:read'), async (req, res, next) => {
  try {
    const roles = await query('SELECT id, name, created_at FROM roles ORDER BY id ASC');
    const mappings = await query(
      `SELECT rp.role_id, p.key_name, p.description
       FROM role_permissions rp
       JOIN permissions p ON rp.permission_id = p.id
       ORDER BY p.key_name ASC`
    );

    const enriched = roles.map((r) => ({
      ...r,
      permissions: mappings.filter((m) => m.role_id === r.id).map((m) => m.key_name),
    }));

    res.json({ roles: enriched });
  } catch (err) {
    next(err);
  }
});

router.get('/permissions', requirePermission('users:read'), async (req, res, next) => {
  try {
    const permissions = await query('SELECT id, key_name, description FROM permissions ORDER BY key_name ASC');
    res.json({ permissions });
  } catch (err) {
    next(err);
  }
});

export default router;
