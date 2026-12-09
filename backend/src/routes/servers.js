import { Router } from 'express';
import { getServers, getMonitoringSource } from '../adapters/monitoring/monitoringProvider.js';
import { protect } from '../middleware/auth.js';
import { requirePermission } from '../middleware/authorization.js';

const router = Router();
router.use(protect);

router.get('/', requirePermission('infrastructure:read'), (req, res, next) => {
  try {
    res.json({ servers: getServers(), source: getMonitoringSource() });
  } catch (err) {
    next(err);
  }
});

export default router;
