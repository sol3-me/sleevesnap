import express from 'express';
import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import { afterEach, test } from 'node:test';
import { createAuthMiddleware } from '../auth.js';
import { refreshLiveConfig, resetLiveConfig } from '../liveConfig.js';
import { featuresRouter } from './features.js';

const USERS: Record<string, { uid: string; email: string; emailVerified: boolean }> = {
  admin: { uid: 'admin', email: 'owner@example.com', emailVerified: true },
  impostor: { uid: 'impostor', email: 'owner@example.com', emailVerified: false },
  ordinary: { uid: 'ordinary', email: 'someone@example.com', emailVerified: true },
};

afterEach(() => resetLiveConfig());

async function getFeatures(token?: string) {
  const app = express();
  app.use('/api/features', createAuthMiddleware(async (t) => {
    const user = USERS[t];
    if (!user) throw new Error('unknown token');
    return user;
  }), featuresRouter);
  const server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  try {
    const res = await fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}/api/features`, {
      headers: token ? { authorization: `Bearer ${token}` } : {},
    });
    return { status: res.status, body: await res.json().catch(() => undefined), cache: res.headers.get('cache-control') };
  } finally {
    server.close();
  }
}

test('while live lookup is admin-only, only a verified admin sees it', async () => {
  await refreshLiveConfig({
    load: async () => ({ scan_limits: JSON.stringify({ admins: ['owner@example.com'] }), live_lookup: 'admins' }),
  });
  const seenBy = async (user: string) => (await getFeatures(user)).body.liveLookup;
  assert.equal(await seenBy('admin'), true);
  assert.equal(await seenBy('ordinary'), false);
  assert.equal(await seenBy('impostor'), false);
});

test('sleeve straightening is on for everyone unless it is switched off or limited to admins', async () => {
  const seenBy = async (user: string) => (await getFeatures(user)).body.sleeveStraightening;
  const load = (sleeve_straightening?: string) =>
    refreshLiveConfig({
      load: async () => ({ scan_limits: JSON.stringify({ admins: ['owner@example.com'] }), sleeve_straightening }),
    });
  await load();
  assert.deepEqual([await seenBy('admin'), await seenBy('ordinary'), await seenBy('impostor')], [true, true, true]);
  await load('admins');
  assert.deepEqual([await seenBy('admin'), await seenBy('ordinary'), await seenBy('impostor')], [true, false, false]);
  await load('off');
  assert.equal(await seenBy('admin'), false);
  await load('everyone');
  assert.equal(await seenBy('ordinary'), true);
});

test('without settings, straightening is on and unfinished features are hidden', async () => {
  assert.deepEqual((await getFeatures('admin')).body, { liveLookup: false, sleeveStraightening: true });
});

test('features need a signed-in user', async () => {
  assert.equal((await getFeatures()).status, 401);
});
