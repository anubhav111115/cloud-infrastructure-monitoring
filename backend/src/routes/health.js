import express from 'express';
import { testConnection } from '../config/db.js';

const router = express.Router();

router.get('/', async (req, res) => {
  try {
    await testConnection();
    res.json({
      status: 'ok',
      database: 'connected',
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    res.status(503).json({
      status: 'error',
      database: 'disconnected',
      message: 'Database connectivity check failed',
      timestamp: new Date().toISOString(),
    });
  }
});

export default router;
