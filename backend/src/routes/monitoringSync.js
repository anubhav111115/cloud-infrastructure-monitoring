// backend/src/routes/monitoringSync.js
// Protected endpoints to trigger and audit synchronization of monitoring data.

import { Router } from 'express';
import { protect } from '../middleware/auth.js';
import { requirePermission } from '../middleware/authorization.js';
import { syncMonitoringData } from '../services/monitoring/monitoringSyncService.js';
import { getSyncHistory, getSyncErrorLogs } from '../services/monitoring/monitoringPersistenceService.js';
import { getMonitoringSource } from '../adapters/monitoring/monitoringProvider.js';

const router = Router();
router.use(protect);

router.post('/', requirePermission('monitoring:sync'), async (req, res, next) => {
  try {
    const summary = await syncMonitoringData({
      triggeredBy: 'manual',
      userId: req.user?.id || null,
    });
    res.json({
      message: 'Synchronization completed',
      summary,
      source: getMonitoringSource(),
    });
  } catch (err) {
    next(err);
  }
});

router.get('/history', requirePermission('infrastructure:read'), async (req, res, next) => {
  try {
    const limit = Math.min(parseInt(req.query.limit || '20', 10), 100);
    const offset = parseInt(req.query.offset || '0', 10);
    const history = await getSyncHistory({ limit, offset });
    res.json({ history });
  } catch (err) {
    next(err);
  }
});

router.get('/errors', requirePermission('infrastructure:read'), async (req, res, next) => {
  try {
    const limit = Math.min(parseInt(req.query.limit || '20', 10), 100);
    const offset = parseInt(req.query.offset || '0', 10);
    const errors = await getSyncErrorLogs({ limit, offset });
    res.json({ errors });
  } catch (err) {
    next(err);
  }
});

export default router;
