import express from 'express';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { after, afterEach, before, test } from 'node:test';
import { Jimp } from 'jimp';
import type { BlobStorageProvider } from '../storage/BlobStorageProvider.js';
import type { CaptureStatus } from '../services/captures/captureStore.js';

const scratchDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sleevesnap-captures-test-'));
process.env.CACHE_DB_PATH = path.join(scratchDir, 'cache.db');

const { db, initDb } = await import('../db.js');
const { createAuthMiddleware } = await import('../auth.js');
const { computeHash } = await import('../imageHash.js');
const store = await import('../services/captures/captureStore.js');
const { createCapturesRouter } = await import('./captures.js');

initDb();

const blobs = new Map<string, Buffer>();
const storage: BlobStorageProvider = {
  put: async (key, data) => {
    blobs.set(key, data);
    return `/covers/${key}`;
  },
  get: async (key) => blobs.get(key) ?? null,
  exists: async (key) => blobs.has(key),
  delete: async (key) => {
    blobs.delete(key);
  },
};
let kicks = 0;

/** Vertical stripes, so different widths give clearly different fingerprints. */
async function photo(stripe: number): Promise<string> {
  const image = new Jimp({ width: 90, height: 80, color: 0x000000ff });
  for (let x = 0; x < 90; x += 1) {
    for (let y = 0; y < 80; y += 1) if (Math.floor(x / stripe) % 2 === 0) image.setPixelColor(0xffffffff, x, y);
  }
  return (await image.getBuffer('image/jpeg')).toString('base64');
}

let server: http.Server;
let base: string;
let PHOTO: string;

before(async () => {
  PHOTO = await photo(10);
  const app = express();
  app.use(express.json({ limit: '20mb' }));
  app.use(
    '/api/captures',
    createAuthMiddleware(async (token) => ({ uid: token, email: `${token}@example.com`, emailVerified: token !== 'unverified' })),
    createCapturesRouter(storage, { kick: () => { kicks += 1; } }),
  );
  server = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  base = `http://127.0.0.1:${(server.address() as { port: number }).port}/api/captures`;
});
after(() => server.close());
afterEach(() => {
  db.exec('DELETE FROM capture_items; DELETE FROM collection;');
  blobs.clear();
  kicks = 0;
});

async function call(method: string, url: string, body?: unknown, user = 'ann'): Promise<{ status: number; json: any }> {
  const res = await fetch(base + url, {
    method,
    headers: { Authorization: `Bearer ${user}`, 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: res.status, json: await res.json().catch(() => undefined) };
}

const album = (id: string, title = 'Rated R') => ({
  releaseGroupId: id,
  artist: 'Queens of the Stone Age',
  title,
  firstReleaseDate: '2000-06-06',
  primaryType: 'Album',
  releaseGroupUrl: `https://musicbrainz.org/release-group/${id}`,
});
const RATED_R = '8d7d6c5b-0000-4000-8000-000000000001';

/** Puts an item straight into the state background work would leave it in. */
function seed(status: CaptureStatus, group: ReturnType<typeof album> | null = null, user = 'ann'): string {
  const id = randomUUID();
  const photoId = `photo-${id}`;
  blobs.set(store.photoKey(photoId), Buffer.from('jpeg'));
  store.insertCapture(
    { uid: user },
    { id, photoId, photoUrl: `/covers/captures/${photoId}.jpg`, phash: 'f0f0f0f0f0f0f0f0', possibleOwnedId: status === 'possibly_owned' ? 'rec' : null, status: 'queued' },
  );
  store.updateCapture(store.getCapture(user, id)!, { status, chosenGroup: group });
  return id;
}

const collection = (user = 'ann') =>
  db.prepare('SELECT * FROM collection WHERE user_id = ?').all(user) as Array<Record<string, unknown>>;
const own = (id: string, fields: { phash?: string; group?: string; artist?: string; title?: string }, user = 'ann') =>
  db
    .prepare('INSERT INTO collection (id, artist, title, date_added, user_id, phash, release_group_id) VALUES (?, ?, ?, 1, ?, ?, ?)')
    .run(id, fields.artist ?? 'X', fields.title ?? 'Y', user, fields.phash ?? null, fields.group ?? null);

test('a photo is saved before the reply and shows in the tray', async () => {
  const id = randomUUID();
  const posted = await call('POST', '/', { id, photo: PHOTO });
  assert.equal(posted.status, 202);
  assert.equal(posted.json.id, id);
  assert.equal(blobs.size, 1);
  assert.equal(kicks, 1);

  const tray = await call('GET', '/');
  assert.equal(tray.json.isRunning, true);
  assert.equal(tray.json.items.length, 1);
  assert.equal(tray.json.items[0].status, 'queued');
  assert.ok(blobs.has(tray.json.items[0].photoUrl.replace('/covers/', '')));
});

test('the tray never exposes the stored email or fingerprint', async () => {
  await call('POST', '/', { id: randomUUID(), photo: PHOTO });
  const { status, json } = await call('GET', '/');
  assert.equal(status, 200);
  assert.equal(json.items.length, 1);
  assert.doesNotMatch(JSON.stringify(json), /example\.com|phash|userId/);
});

test('only a verified email is stored', async () => {
  const [a, b] = [randomUUID(), randomUUID()];
  await call('POST', '/', { id: a, photo: PHOTO });
  await call('POST', '/', { id: b, photo: PHOTO }, 'unverified');
  assert.equal(store.getCapture('ann', a)?.userEmail, 'ann@example.com');
  assert.equal(store.getCapture('unverified', b)?.userEmail, null);
});

test('sending the same upload again, even at once, keeps one item and one photo', async () => {
  const body = { id: randomUUID(), photo: PHOTO };
  const replies = await Promise.all([call('POST', '/', body), call('POST', '/', body)]);
  replies.push(await call('POST', '/', body));
  assert.deepEqual(replies.map((r) => r.status), [202, 202, 202]);
  assert.equal(store.countCaptures('ann'), 1);
  assert.equal(blobs.size, 1);
});

test('rejects bad ids, bad images and ids that belong to someone else', async () => {
  assert.equal((await call('POST', '/', { id: '../../etc/passwd', photo: PHOTO })).status, 400);
  assert.equal((await call('POST', '/', { id: randomUUID() })).status, 400);
  assert.equal((await call('POST', '/', { id: randomUUID(), photo: 'bm90IGFuIGltYWdl' })).status, 400);
  assert.equal(blobs.size, 0);

  const id = randomUUID();
  await call('POST', '/', { id, photo: PHOTO }, 'bob');
  assert.equal((await call('POST', '/', { id, photo: PHOTO })).status, 409);
  assert.equal(blobs.size, 1);
});

test('stops at 500 items, but still accepts a repeat of a saved one', async () => {
  const id = randomUUID();
  await call('POST', '/', { id, photo: PHOTO });
  for (let i = 0; i < 499; i += 1) seed('ready');
  assert.equal((await call('POST', '/', { id: randomUUID(), photo: PHOTO })).status, 409);
  assert.equal((await call('POST', '/', { id, photo: PHOTO })).status, 202);
  assert.equal((await call('POST', '/', { id: randomUUID(), photo: PHOTO }, 'bob')).status, 202);
});

test('a photo like one in your own collection is flagged, never added', async () => {
  const phash = await computeHash(Buffer.from(PHOTO, 'base64'));
  own('mine', { phash });
  const id = randomUUID();
  const { json } = await call('POST', '/', { id, photo: PHOTO });
  assert.equal(json.status, 'possibly_owned');
  assert.equal(json.possibleOwnedId, 'mine');
  assert.equal(collection().length, 1);

  // Bob doesn't own it, so Ann's record must not affect him.
  assert.equal((await call('POST', '/', { id: randomUUID(), photo: PHOTO }, 'bob')).json.status, 'queued');

  const rejected = await call('PATCH', `/${id}`, { action: 'not_this_one' });
  assert.equal(rejected.json.status, 'queued');
  assert.equal(rejected.json.possibleOwnedId, null);
});

test("nobody can see or change another person's items", async () => {
  const id = seed('ready', album(RATED_R), 'bob');
  assert.deepEqual((await call('GET', '/')).json.items, []);
  assert.equal((await call('PATCH', `/${id}`, { action: 'choose', group: album('other') })).status, 404);
  assert.deepEqual((await call('POST', '/add', { ids: [id] })).json, { added: [], alreadyOwned: [], skipped: [id] });
  await call('DELETE', `/${id}`);
  assert.equal(store.getCapture('bob', id)?.chosenGroup?.releaseGroupId, RATED_R);
  assert.equal(blobs.size, 1);
  assert.equal(collection().length + collection('bob').length, 0);
});

test('choosing an album makes any settled or paused item ready', async () => {
  for (const status of ['needs_choice', 'unrecognised', 'waiting_for_scans', 'failed', 'ready', 'possibly_owned'] as const) {
    const id = seed(status);
    const { status: code, json } = await call('PATCH', `/${id}`, { action: 'choose', group: album(RATED_R) });
    assert.equal(code, 200, status);
    assert.equal(json.status, 'ready', status);
    assert.equal(json.chosenGroup.releaseGroupId, RATED_R, status);
    assert.equal(json.possibleOwnedId, null, status);
  }
});

test('refuses changes that make no sense', async () => {
  const running = seed('queued');
  assert.equal((await call('PATCH', `/${running}`, { action: 'choose', group: album(RATED_R) })).status, 409);
  const unsure = seed('needs_choice');
  assert.equal((await call('PATCH', `/${unsure}`, { action: 'retry' })).status, 409);
  assert.equal((await call('PATCH', `/${unsure}`, { action: 'not_this_one' })).status, 409);
  assert.equal((await call('PATCH', `/${unsure}`, { action: 'explode' })).status, 400);
  assert.equal((await call('PATCH', `/${unsure}`, { action: 'choose', group: { title: 'No id' } })).status, 400);
  assert.equal(
    (await call('PATCH', `/${unsure}`, { action: 'choose', group: { ...album(RATED_R), releaseGroupUrl: 'javascript:alert(1)' } })).status,
    400,
  );
});

test('retrying keeps a paid AI result', async () => {
  const unpaid = seed('failed');
  const paid = seed('failed');
  store.updateCapture(store.getCapture('ann', paid)!, {
    guesses: [{ artist: 'A', title: 'B', confidence: 0.9 }],
    attempts: 3,
    error: 'lookup_failed',
  });
  assert.equal((await call('PATCH', `/${unpaid}`, { action: 'retry' })).json.status, 'queued');
  const { json } = await call('PATCH', `/${paid}`, { action: 'retry' });
  assert.equal(json.status, 'identified');
  assert.equal(json.error, null);
  assert.equal(store.getCapture('ann', paid)?.attempts, 0);
  assert.equal(kicks, 2);
});

test('adding saves the album with official artwork, the photo behind it, and its fingerprint', async () => {
  const id = seed('ready', album(RATED_R));
  const photoUrl = store.getCapture('ann', id)!.photoUrl;
  const { json } = await call('POST', '/add', { ids: [id] });
  assert.deepEqual(json, { added: [id], alreadyOwned: [], skipped: [] });

  const [record] = collection();
  assert.equal(record.artist, 'Queens of the Stone Age');
  assert.equal(record.title, 'Rated R');
  assert.equal(record.year, '2000');
  assert.equal(record.release_group_id, RATED_R);
  assert.equal(record.musicbrainz_id, null);
  assert.equal(record.cover_url, `https://coverartarchive.org/release-group/${RATED_R}/front-500`);
  assert.equal(record.thumbnail_url, photoUrl);
  assert.equal(record.phash, 'f0f0f0f0f0f0f0f0');
  assert.equal(store.countCaptures('ann'), 0);
  assert.equal(blobs.size, 1, 'the photo is kept');
});

test('adding skips owned albums and reports every item', async () => {
  own('by-id', { group: 'owned-group' });
  own('by-name', { artist: 'queens of the stone age', title: 'songs for the deaf' });
  const first = seed('ready', album(RATED_R));
  const twin = seed('ready', album(RATED_R));
  const ownedById = seed('ready', album('owned-group'));
  const ownedByName = seed('ready', album('songs', 'Songs for the Deaf'));
  const unsure = seed('needs_choice');
  const gone = randomUUID();

  const { json } = await call('POST', '/add', { ids: [first, twin, ownedById, ownedByName, unsure, gone] });
  assert.deepEqual(json, { added: [first], alreadyOwned: [twin, ownedById, ownedByName], skipped: [unsure, gone] });
  assert.equal(collection().length, 3);
  assert.deepEqual(store.listCaptures('ann').map((i) => i.id), [unsure]);
  assert.equal(blobs.size, 2, 'photos of already owned albums are removed');
  assert.equal((await call('POST', '/add', { ids: 'all' })).status, 400);
});

test('discarding removes the item and its photo', async () => {
  const id = seed('needs_choice');
  assert.equal((await call('DELETE', `/${id}`)).status, 200);
  assert.equal(store.countCaptures('ann'), 0);
  assert.equal(blobs.size, 0);
  assert.equal((await call('DELETE', `/${id}`)).status, 200, 'repeating it is harmless');
});

test('a tray with nothing in progress is not running', async () => {
  seed('ready', album(RATED_R));
  seed('waiting_for_scans');
  assert.equal((await call('GET', '/')).json.isRunning, false);
});
