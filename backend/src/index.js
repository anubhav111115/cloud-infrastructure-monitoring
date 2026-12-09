import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import rateLimit from 'express-rate-limit';
import authRoutes from './routes/auth.js';
import healthRouter from './routes/health.js';
import serversRouter from './routes/servers.js';
import servicesRouter from './routes/services.js';
import usersRouter from './routes/users.js';
import rolesRouter from './routes/roles.js';
import sessionsRouter from './routes/sessions.js';
import incidentsRouter from './routes/incidents.js';
import metricsRouter from './routes/metrics.js';
import auditRouter from './routes/audit.js';
import monitoringSyncRouter from './routes/monitoringSync.js';
import { csrfProtection } from './middleware/csrf.js';
import { notFoundHandler, errorHandler } from './middleware/errorHandler.js';
import { startScheduler, stopScheduler } from './scheduler.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, '../.env'), quiet: true });

const app = express();
const PORT = process.env.PORT || 5000;

app.use(helmet());
app.use(express.json());
app.use(cookieParser());
app.use(
  cors({
    origin: process.env.FRONTEND_ORIGIN || 'http://localhost:5173',
    credentials: true,
  })
);

const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: process.env.NODE_ENV === 'test' ? 1000 : 200,
  message: { message: 'Too many requests from this IP, please try again later.' },
});
app.use('/api', apiLimiter);
app.use('/api', csrfProtection);

// Routes
app.use('/api/v1/health', healthRouter);
app.use('/api/v1/auth', authRoutes);
app.use('/api/v1/servers', serversRouter);
app.use('/api/v1/services', servicesRouter);
app.use('/api/v1/users', usersRouter);
app.use('/api/v1/roles', rolesRouter);
app.use('/api/v1/sessions', sessionsRouter);
app.use('/api/v1/incidents', incidentsRouter);
app.use('/api/v1/metrics', metricsRouter);
app.use('/api/v1/audit', auditRouter);
app.use('/api/v1/monitoringSync', monitoringSyncRouter);

app.get('/', (req, res) => {
  res.send('CloudOps Backend is running');
});

app.use(notFoundHandler);
app.use(errorHandler);

if (process.env.NODE_ENV !== 'test') {
  const server = app.listen(PORT, () => {
    console.log(`Backend listening on port ${PORT}`);
    startScheduler();
  });

  const gracefulShutdown = () => {
    console.log('Stopping CloudOps backend gracefully...');
    stopScheduler();
    server.close(() => {
      console.log('HTTP server closed');
      process.exit(0);
    });
  };

  process.on('SIGTERM', gracefulShutdown);
  process.on('SIGINT', gracefulShutdown);
}

export default app;
