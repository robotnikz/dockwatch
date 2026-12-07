import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';

describe('api mount integration', () => {
  it('mounts all expected /api route groups', async () => {
    const app = createApp();

    const checks = await Promise.all([
      request(app).get('/api/settings'),
      request(app).get('/api/updates'),
      request(app).post('/api/convert').send({}),
      request(app).get('/api/resources/demo'),
      request(app).get('/api/meta/version'),
      request(app).get('/api/stacks'),
      request(app).get('/api/cleanup'),
      request(app).get('/api/stats'),
    ]);

    for (const res of checks) {
      expect(res.status).not.toBe(404);
    }
  });

  it('exposes an unauthenticated health endpoint', async () => {
    const app = createApp();

    const res = await request(app).get('/api/health');

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: 'ok' });
  });

  it('sends security headers including a strict Content-Security-Policy', async () => {
    const app = createApp();

    const res = await request(app).get('/api/health');

    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['x-frame-options']).toBe('DENY');
    const csp = String(res.headers['content-security-policy'] || '');
    expect(csp).toContain("default-src 'self'");
    expect(csp).toContain("script-src 'self'");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).not.toContain('unsafe-eval');
    expect(csp).not.toContain('fonts.googleapis.com');
  });
});
