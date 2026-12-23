import express from 'express';
import assert from 'node:assert/strict';
import http from 'node:http';
import { test } from 'node:test';
import { createAuthMiddleware } from './auth.js';
import { apiLimiter, captureLimiter, createSignedInGuards, scanLimiter } from './rateLimiters.js';

async function startTestServer(limiter: express.RequestHandler): Promise<{ server: http.Server; port: number }> {
  const app = express();
  app.get('/probe', limiter, (_req, res) => res.json({ ok: true }));

  return await new Promise((resolve) => {
    const server = app.listen(0, '127.0.0.1', () => {
      const address = server.address();
      if (!address || typeof address === 'string') {
        throw new Error('Expected an ephemeral TCP port');
      }
      resolve({ server, port: address.port });
    });
  });
}

async function closeServer(server: http.Server): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    server.close((err) => (err ? reject(err) : resolve()));
  });
}

async function get(port: number): Promise<{ statusCode: number; json: unknown }> {
  return await new Promise((resolve, reject) => {
    http
      .get({ hostname: '127.0.0.1', port, path: '/probe' }, (res) => {
        let data = '';
        res.setEncoding('utf8');
        res.on('data', (chunk) => (data += chunk));
        res.on('end', () => {
          resolve({ statusCode: res.statusCode ?? 0, json: data ? JSON.parse(data) : undefined });
        });
      })
      .on('error', reject);
  });
}

test('scanLimiter allows up to 30 requests per window and 429s beyond it', async () => {
  const { server, port } = await startTestServer(scanLimiter);

  try {
    const results: number[] = [];
    for (let i = 0; i < 31; i++) {
      const res = await get(port);
      results.push(res.statusCode);
    }

    assert.equal(results.slice(0, 30).every((code) => code !== 429), true);
    assert.equal(results[30], 429);
  } finally {
    await closeServer(server);
  }
});

test('apiLimiter allows up to 100 requests per window and 429s beyond it', async () => {
  const { server, port } = await startTestServer(apiLimiter);

  try {
    const results: number[] = [];
    for (let i = 0; i < 101; i++) {
      const res = await get(port);
      results.push(res.statusCode);
    }

    assert.equal(results.slice(0, 100).every((code) => code !== 429), true);
    assert.equal(results[100], 429);
  } finally {
    await closeServer(server);
  }
});

test('captureLimiter allows 60 uploads a minute and 429s beyond it', async () => {
  const { server, port } = await startTestServer(captureLimiter);

  try {
    const results: number[] = [];
    for (let i = 0; i < 61; i++) results.push((await get(port)).statusCode);

    assert.equal(results.slice(0, 60).every((code) => code !== 429), true);
    assert.equal(results[60], 429);
  } finally {
    await closeServer(server);
  }
});

// Signed-in routes, where the token is the user's id. Everyone here shares one address, as they do behind a proxy.
async function withSignedInRoutes(
  run: (send: (path: string, user?: string, method?: string) => Promise<number>) => Promise<void>,
): Promise<void> {
  const guards = createSignedInGuards(
    createAuthMiddleware(async (token) => {
      if (token === 'forged') throw new Error('invalid token');
      return { uid: token };
    }),
  );
  const app = express();
  const ok: express.RequestHandler = (_req, res) => void res.json({ ok: true });
  app.use('/api', guards.api, ok);
  app.use('/scan', guards.scan, ok);
  app.use('/captures', guards.captures, ok);
  const server = await new Promise<http.Server>((resolve) => {
    const started = app.listen(0, '127.0.0.1', () => resolve(started));
  });
  const { port } = server.address() as { port: number };

  try {
    await run(async (path, user, method = 'GET') => {
      const headers: Record<string, string> = user ? { authorization: `Bearer ${user}` } : {};
      const res = await fetch(`http://127.0.0.1:${port}${path}`, { method, headers });
      await res.text();
      return res.status;
    });
  } finally {
    server.closeAllConnections();
    await closeServer(server);
  }
}

async function repeat(times: number, send: () => Promise<number>): Promise<number[]> {
  const statuses: number[] = [];
  for (let i = 0; i < times; i++) statuses.push(await send());
  return statuses;
}

for (const { path, method, limit } of [
  { path: '/api', method: 'GET', limit: 100 },
  { path: '/scan', method: 'POST', limit: 30 },
  { path: '/captures', method: 'POST', limit: 60 },
]) {
  test(`one user reaching the ${path} limit doesn't stop another`, async () => {
    await withSignedInRoutes(async (send) => {
      const busy = await repeat(limit + 1, () => send(path, `busy-${path}`, method));
      assert.deepEqual(busy, [...Array(limit).fill(200), 429]);
      assert.equal(await send(path, `other-${path}`, method), 200);
    });
  });
}

test('checking on the tray counts towards the general limit, not the upload one', async () => {
  await withSignedInRoutes(async (send) => {
    const checks = await repeat(100, () => send('/captures', 'tray-user'));
    assert.deepEqual(checks, Array(100).fill(200));
    assert.equal(await send('/captures', 'tray-user'), 429);
    assert.equal(await send('/captures', 'tray-user', 'POST'), 200);
  });
});

test("requests that aren't signed in are refused without using up anyone's allowance", async () => {
  await withSignedInRoutes(async (send) => {
    const refused = [
      ...(await repeat(60, () => send('/api'))),
      ...(await repeat(60, () => send('/api', 'forged'))),
    ];
    assert.deepEqual(refused, Array(120).fill(401));
    assert.equal(await send('/api', 'patient-user'), 200);
  });
});
