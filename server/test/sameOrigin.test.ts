import express from 'express';
import request from 'supertest';
import { afterEach, describe, expect, it } from 'vitest';
import { sameOriginGuard } from '../src/middleware/sameOrigin.js';

function buildApp() {
  const app = express();
  app.use('/api', sameOriginGuard);
  app.post('/api/stacks/web/up', (_req, res) => res.json({ ok: true }));
  app.get('/api/stacks', (_req, res) => res.json([]));
  return app;
}

describe('sameOriginGuard', () => {
  afterEach(() => {
    delete process.env.DOCKWATCH_CORS_ORIGINS;
    delete process.env.DOCKWATCH_CORS_ALLOW_ALL;
  });

  it('accepts a POST from the same origin', async () => {
    const res = await request(buildApp())
      .post('/api/stacks/web/up')
      .set('Host', '192.168.1.200:3333')
      .set('Origin', 'http://192.168.1.200:3333')
      .set('Sec-Fetch-Site', 'same-origin');
    expect(res.status).toBe(200);
  });

  it('accepts the same origin behind a reverse proxy (X-Forwarded-Host)', async () => {
    const res = await request(buildApp())
      .post('/api/stacks/web/up')
      .set('Host', 'dockwatch:3000')
      .set('X-Forwarded-Host', 'dockwatch.example.com')
      .set('Origin', 'https://dockwatch.example.com');
    expect(res.status).toBe(200);
  });

  it('rejects a POST from another port on the same host (same-site form post)', async () => {
    const res = await request(buildApp())
      .post('/api/stacks/web/up')
      .set('Host', '192.168.1.200:3333')
      .set('Origin', 'http://192.168.1.200:8080')
      .set('Sec-Fetch-Site', 'same-site');
    expect(res.status).toBe(403);
    expect(res.body.code).toBe('ORIGIN_REJECTED');
  });

  it('rejects a POST without Origin when the browser marks it cross-site', async () => {
    const res = await request(buildApp())
      .post('/api/stacks/web/up')
      .set('Host', '192.168.1.200:3333')
      .set('Sec-Fetch-Site', 'cross-site');
    expect(res.status).toBe(403);
  });

  it('rejects Origin "null" (sandboxed pages)', async () => {
    const res = await request(buildApp())
      .post('/api/stacks/web/up')
      .set('Host', '192.168.1.200:3333')
      .set('Origin', 'null');
    expect(res.status).toBe(403);
  });

  it('accepts non-browser clients without Origin', async () => {
    const res = await request(buildApp()).post('/api/stacks/web/up');
    expect(res.status).toBe(200);
  });

  it('accepts an origin listed in DOCKWATCH_CORS_ORIGINS', async () => {
    process.env.DOCKWATCH_CORS_ORIGINS = 'http://tools.lan:8080';
    const res = await request(buildApp())
      .post('/api/stacks/web/up')
      .set('Host', '192.168.1.200:3333')
      .set('Origin', 'http://tools.lan:8080');
    expect(res.status).toBe(200);
  });

  it('accepts everything when DOCKWATCH_CORS_ALLOW_ALL=true', async () => {
    process.env.DOCKWATCH_CORS_ALLOW_ALL = 'true';
    const res = await request(buildApp())
      .post('/api/stacks/web/up')
      .set('Origin', 'http://evil.example');
    expect(res.status).toBe(200);
  });

  it('never blocks safe methods', async () => {
    const res = await request(buildApp()).get('/api/stacks').set('Origin', 'http://evil.example');
    expect(res.status).toBe(200);
  });
});
