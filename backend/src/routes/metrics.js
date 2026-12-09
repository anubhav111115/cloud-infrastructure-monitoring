import { Router } from 'express';
import { getSnapshots, getMonitoringSource } from '../adapters/monitoring/monitoringProvider.js';
import { protect } from '../middleware/auth.js';
import { requirePermission } from '../middleware/authorization.js';

const router = Router();
router.use(protect);

router.get('/snapshots', requirePermission('dashboard:read'), (req, res, next) => {
  try {
    res.json({ snapshots: getSnapshots(), source: getMonitoringSource() });
  } catch (err) {
    next(err);
  }
});

export default router;
