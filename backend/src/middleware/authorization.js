import { query } from '../config/db.js';

export const requirePermission = (perm) => {
  return async (req, res, next) => {
    const user = req.user;
    if (!user) {
      return res.status(401).json({ message: 'Authentication required' });
    }

    try {
      const rows = await query(
        `SELECT 1
         FROM role_permissions rp
         JOIN permissions p ON rp.permission_id = p.id
         WHERE rp.role_id = ? AND p.key_name = ?
         LIMIT 1`,
        [user.role_id, perm]
      );

      if (rows.length > 0) {
        return next();
      }
      return res.status(403).json({ message: 'Forbidden: insufficient permissions' });
    } catch (err) {
      return next(err);
    }
  };
};
