import request from 'supertest';
import app from '../src/index.js';
import { closePool } from '../src/config/db.js';

describe('Health endpoint', () => {
  afterAll(async () => {
    await closePool();
  });

  test('should return status ok and connected database', async () => {
    const res = await request(app).get('/api/v1/health');
    expect(res.statusCode).toBe(200);
    expect(res.body).toHaveProperty('status', 'ok');
    expect(res.body).toHaveProperty('database', 'connected');
    expect(res.body).toHaveProperty('timestamp');
  });
});
