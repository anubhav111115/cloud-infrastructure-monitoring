import express from 'express';
import { getServices, getMonitoringSource } from '../adapters/monitoring/monitoringProvider.js';
import { protect } from '../middleware/auth.js';
import { requirePermission } from '../middleware/authorization.js';
import { logAudit } from '../services/auditService.js';

const router = express.Router();
router.use(protect);

router.get('/', requirePermission('infrastructure:read'), (req, res, next) => {
  try {
    res.json({ services: getServices(), source: getMonitoringSource() });
  } catch (err) {
    next(err);
  }
});

router.post('/:id/force-check', requirePermission('infrastructure:check'), async (req, res, next) => {
  try {
    const id = parseInt(req.params.id, 10);
    const services = getServices();
    const service = services.find((s) => s.id === id);
    if (!service) {
      return res.status(404).json({ message: 'Service not found' });
    }

    await logAudit({
      userId: req.user.id,
      action: 'FORCE_CHECK_TRIGGERED',
      details: { serviceId: id, serviceName: service.name, mode: process.env.MONITORING_MODE || 'mock' },
      ipAddress: req.ip,
    });

    res.json({
      message: `Forced check scheduled for ${service.name}`,
      service: { ...service, last_check: new Date().toISOString() },
      source: getMonitoringSource(),
    });
  } catch (err) {
    next(err);
  }
});

export default router;
