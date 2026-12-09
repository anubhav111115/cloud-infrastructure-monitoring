import {
  startScheduler,
  stopScheduler,
  isRunning,
} from '../src/scheduler.js';

describe('Controlled Monitoring Scheduler Unit Tests', () => {
  const origEnv = process.env.MONITORING_SCHEDULER_ENABLED;

  beforeEach(() => {
    delete process.env.MONITORING_SCHEDULER_ENABLED;
    stopScheduler();
  });

  afterEach(() => {
    stopScheduler();
    if (origEnv !== undefined) {
      process.env.MONITORING_SCHEDULER_ENABLED = origEnv;
    } else {
      delete process.env.MONITORING_SCHEDULER_ENABLED;
    }
  });

  test('Scheduler is disabled by default when env var is absent', () => {
    const started = startScheduler();
    expect(started).toBe(false);
    expect(isRunning()).toBe(false);
  });

  test('Scheduler does not start when env var is explicitly false', () => {
    process.env.MONITORING_SCHEDULER_ENABLED = 'false';
    const started = startScheduler();
    expect(started).toBe(false);
    expect(isRunning()).toBe(false);
  });

  test('Scheduler starts when forced or enabled, and shuts down gracefully', () => {
    const started = startScheduler({ force: true, cronExpr: '*/10 * * * *' });
    expect(started).toBe(true);
    expect(isRunning()).toBe(true);

    stopScheduler();
    expect(isRunning()).toBe(false);
  });

  test('Scheduler rejects invalid cron expressions safely without throwing', () => {
    const started = startScheduler({ force: true, cronExpr: 'invalid-cron-pattern' });
    expect(started).toBe(false);
    expect(isRunning()).toBe(false);
  });

  test('Scheduler starts with custom interval and stops cleanly', () => {
    const started = startScheduler({ force: true, intervalMs: 60000 });
    expect(started).toBe(true);
    expect(isRunning()).toBe(true);

    stopScheduler();
    expect(isRunning()).toBe(false);
  });
});
