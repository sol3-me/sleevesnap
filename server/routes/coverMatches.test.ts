import express from 'express';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';

const scratchDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sleevesnap-cover-matches-test-'));
process.env.CACHE_DB_PATH = path.join(scratchDir, 'cache.db');
process.env.STORAGE_LOCAL_PATH = path.join(scratchDir, 'covers');

const { db, initDb } = await import('../db.js');
const { createStorageProvider } = await import('../storage/index.js');
const { createCoverMatchesRouter } = await import('./coverMatches.js');
initDb();

const THE_GAME = '75702ddf-a46c-3cac-bace-0a466eb3c37c';
const PABLO_HONEY = 'cd76f76b-ff15-3784-a71d-4da3078a6851';
const NO_COVER = '00000000-0000-4000-8000-000000000000';
const LOST = '00000000-0000-4000-8000-000000000001';
const art = (id: string) => fs.readFileSync(new URL(`../../public/demo-data/art/${id}.jpg`, import.meta.url));

const storage = createStorageProvider();
const own = (id: string, userId: string, coverUrl: string | null, source = 'user') =>
  db
    .prepare('INSERT INTO collection (id, user_id, artist, title, date_added, cover_url, cover_source) VALUES (?, ?, ?, ?, 1, ?, ?)')
    .run(id, userId, 'Queen', id, coverUrl, source);

const album = (releaseGroupId: string) => ({ releaseGroupId, title: releaseGroupId, artist: 'Queen', releaseGroupUrl: '' });

async function compare(body: object, path = '') {
  const asked: string[] = [];
  const app = express().use(express.json({ limit: '5mb' }));
  app.use((req, _res, next) => {
    req.user = { uid: 'user-a', email: 'a@example.com' };
    next();
  });
  app.use(
    createCoverMatchesRouter({
      storage,
      fetchCover: async (id) => {
        asked.push(id);
        if (id === LOST) throw new Error('timed out');
        return id === NO_COVER ? null : art(id);
      },
      widerSearches: () => [async () => [album(PABLO_HONEY)], async () => [album(THE_GAME)]],
    }),
  );
  const server = app.listen(0);
  try {
    const res = await fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}/${path}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
    const { matches, groups } = (await res.json().catch(() => ({}))) as { matches?: string[]; groups?: unknown[] };
    return { status: res.status, matches, ...(path && { groups }), asked };
  } finally {
    server.close();
  }
}

test('a photo is compared with the covers of the albums found, leaving out those with none', async () => {
  const photo = art(THE_GAME).toString('base64');
  const { status, matches } = await compare({ photo, releaseGroupIds: [NO_COVER, LOST, PABLO_HONEY, THE_GAME] });
  assert.equal(status, 200);
  assert.deepEqual(matches, [THE_GAME]);
});

test("an owned album is compared by the user's own photo of it", async () => {
  own('mine', 'user-a', await storage.put('scans/mine.jpg', art(THE_GAME), 'image/jpeg'));
  const { matches } = await compare({ recordId: 'mine', releaseGroupIds: [PABLO_HONEY, THE_GAME] });
  assert.deepEqual(matches, [THE_GAME]);
});

test('an album without a photo has nothing to compare', async () => {
  own('official', 'user-a', 'https://coverartarchive.org/release-group/x/front-500', 'musicbrainz');
  own('bare', 'user-a', null, 'musicbrainz');
  for (const recordId of ['official', 'bare']) {
    assert.deepEqual(await compare({ recordId, releaseGroupIds: [THE_GAME] }), { status: 200, matches: [], asked: [] });
  }
});

test("nobody can compare with someone else's photo", async () => {
  own('theirs', 'user-b', await storage.put('scans/theirs.jpg', art(THE_GAME), 'image/jpeg'));
  assert.equal((await compare({ recordId: 'theirs', releaseGroupIds: [THE_GAME] })).status, 404);
});

test('only a few real album ids are looked up', async () => {
  const photo = art(THE_GAME).toString('base64');
  for (const releaseGroupIds of [undefined, 'x', ['../../secrets'], Array(26).fill(THE_GAME)]) {
    const { status, asked } = await compare({ photo, releaseGroupIds });
    assert.equal(status, 400);
    assert.deepEqual(asked, []);
  }
  assert.equal((await compare({ releaseGroupIds: [THE_GAME] })).status, 400);
  assert.equal((await compare({ photo: 'bm90IGEgcGhvdG8=', releaseGroupIds: [THE_GAME] })).status, 400);
});

test('when no cover found so far matches, a wider search finds the album that does', async () => {
  const photo = art(THE_GAME).toString('base64');
  const { status, groups, asked } = await compare({ photo, intent: { title: 'Jazz', artist: 'Queen' }, seen: [PABLO_HONEY] }, 'wider');
  assert.equal(status, 200);
  assert.deepEqual(groups, [album(THE_GAME)]);
  assert.deepEqual(asked, [THE_GAME], 'covers compared before are not fetched again');
  assert.equal((await compare({ photo, seen: [] }, 'wider')).status, 400);
});
