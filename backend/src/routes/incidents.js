// backend/src/routes/incidents.js
import { Router } from 'express';
import { getMonitoringSource } from '../adapters/monitoring/monitoringProvider.js';
import { protect } from '../middleware/auth.js';
import { requirePermission } from '../middleware/authorization.js';
import { logAudit } from '../services/auditService.js';
import { fetchIncidents, resolveIncident } from '../services/monitoring/monitoringPersistenceService.js';

const router = Router();
router.use(protect);

router.get('/', requirePermission('incidents:read'), async (req, res, next) => {
  try {
    const { status } = req.query;
    const incidents = await fetchIncidents({ status });
    res.json({
      incidents,
      source: getMonitoringSource(),
    });
  } catch (err) {
    next(err);
  }
});

router.put('/:id/resolve', requirePermission('incidents:write'), async (req, res, next) => {
  try {
    const id = parseInt(req.params.id, 10);
    const notes = typeof req.body?.notes === 'string' && req.body.notes.trim()
      ? req.body.notes.trim()
      : 'Resolved by operator';
    await resolveIncident(id, notes);
    await logAudit({
      userId: req.user.id,
      action: 'INCIDENT_RESOLVED',
      details: { incidentId: id, notes },
      ipAddress: req.ip,
    });
    // Return updated incident
    const all = await fetchIncidents({});
    const incident = all.find(i => i.id === id);
    res.json({ incident, source: getMonitoringSource() });
  } catch (err) {
    next(err);
  }
});

export default router;
