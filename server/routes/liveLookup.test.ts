import express from 'express';
import { Jimp } from 'jimp';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, test } from 'node:test';

const scratchDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sleevesnap-live-lookup-test-'));
process.env.CACHE_DB_PATH = path.join(scratchDir, 'cache.db');
process.env.STORAGE_LOCAL_PATH = path.join(scratchDir, 'covers');

const { db, initDb } = await import('../db.js');
const { refreshLiveConfig, resetLiveConfig } = await import('../liveConfig.js');
const { createSwatchFiller } = await import('../services/coverSwatches.js');
const { createLiveLookupRouter } = await import('./liveLookup.js');
initDb();

const ALBUM = '75702ddf-a46c-3cac-bace-0a466eb3c37c';
const OTHER_ALBUM = 'cd76f76b-ff15-3784-a71d-4da3078a6851';
const EDITION = '11111111-1111-4111-8111-111111111111';
const RED = 0xff0000ff;
const BLUE = 0x0000ffff;

const picture = (color: number) => new Jimp({ width: 60, height: 60, color }).getBuffer('image/png');

/** Stand-ins for the user's photos and the Cover Art Archive, which remember what they were asked for. */
function pictures(found: Record<string, number | Error>) {
  const asked: string[] = [];
  const find = async (name: string) => {
    asked.push(name);
    const colour = found[name];
    if (colour instanceof Error) throw colour;
    return colour === undefined ? null : picture(colour);
  };
  return { asked, filler: createSwatchFiller({ readPhoto: find, fetchArt: find }) };
}

function own(id: string, columns: Record<string, string> = {}, userId = 'owner') {
  const row = { id, user_id: userId, artist: 'Queen', title: id, date_added: 1, ...columns };
  const names = Object.keys(row);
  db.prepare(`INSERT INTO collection (${names.join()}) VALUES (${names.map(() => '?').join()})`).run(...Object.values(row));
}

async function getCovers(filler: ReturnType<typeof createSwatchFiller>, uid = 'owner', emailVerified = true) {
  const app = express();
  app.use((req, _res, next) => {
    req.user = { uid, email: `${uid}@example.com`, emailVerified };
    next();
  });
  app.use(createLiveLookupRouter(filler));
  const server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  try {
    const res = await fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}/covers`);
    return { status: res.status, body: await res.json() };
  } finally {
    server.close();
  }
}

/** The colour of a swatch's first pixel. */
const colourOf = (swatch: string) => [...Buffer.from(swatch, 'base64').subarray(0, 3)];

const rollOut = (live_lookup: string) =>
  refreshLiveConfig({ load: async () => ({ scan_limits: JSON.stringify({ admins: ['owner@example.com'] }), live_lookup }) });

beforeEach(async () => {
  db.exec('DELETE FROM collection; DELETE FROM cover_swatches');
  await rollOut('admins');
});
afterEach(() => resetLiveConfig());

test('only people live lookup is switched on for can load covers for it', async () => {
  const { filler, asked } = pictures({});
  own('mine', { release_group_id: ALBUM }, 'someone');
  assert.equal((await getCovers(filler, 'someone')).status, 403);
  assert.equal((await getCovers(filler, 'owner', false)).status, 403);
  assert.deepEqual(asked, [], 'covers were fetched for someone who cannot use them');
  assert.equal((await getCovers(filler)).status, 200);
  await rollOut('off');
  assert.equal((await getCovers(filler)).status, 403);
});

test('each record gets a small swatch of every picture of its sleeve', async () => {
  const { filler } = pictures({ [`release-group/${ALBUM}`]: RED, [`release/${EDITION}`]: BLUE, 'collection-covers/mine.jpg': BLUE });
  own('official', { release_group_id: ALBUM, musicbrainz_id: EDITION });
  own('photo', { cover_url: '/covers/collection-covers/mine.jpg', cover_source: 'user' });
  await filler.drain('owner');
  const { body } = await getCovers(filler);
  const colours = (id: string) =>
    body.covers.filter((c: { recordId: string }) => c.recordId === id).map((c: { swatch: string }) => colourOf(c.swatch).join());
  assert.deepEqual(colours('official').sort(), ['0,0,255', '255,0,0']);
  assert.deepEqual(colours('photo'), ['0,0,255']);
  assert.equal(Buffer.from(body.covers[0].swatch, 'base64').length, 24 * 24 * 3);
  assert.equal(body.missing, 0);
});

test("nobody else's records are included", async () => {
  const { filler } = pictures({ [`release-group/${ALBUM}`]: RED });
  own('mine', { release_group_id: ALBUM });
  own('theirs', { release_group_id: ALBUM }, 'someone');
  await filler.drain('owner');
  const { body } = await getCovers(filler);
  assert.deepEqual(body.covers.map((c: { recordId: string }) => c.recordId), ['mine']);
});

test('asking for covers fetches the ones not ready yet, and says how many albums are waiting', async () => {
  const { filler, asked } = pictures({ [`release-group/${ALBUM}`]: RED });
  own('mine', { release_group_id: ALBUM });
  assert.deepEqual((await getCovers(filler)).body, { covers: [], missing: 1 });
  await filler.drain('owner');
  assert.equal((await getCovers(filler)).body.covers.length, 1);
  assert.deepEqual(asked, [`release-group/${ALBUM}`], 'a cover already kept was fetched again');
});

test('an album with no cover is not waited for, but a failed fetch is tried again', async () => {
  const found: Record<string, number | Error> = { [`release-group/${ALBUM}`]: new Error('timed out') };
  const { filler } = pictures(found);
  own('unlucky', { release_group_id: ALBUM });
  own('no cover', { release_group_id: OTHER_ALBUM });
  await filler.drain('owner');
  assert.deepEqual((await getCovers(filler)).body, { covers: [], missing: 1 });
  found[`release-group/${ALBUM}`] = RED;
  await filler.drain('owner');
  assert.equal((await getCovers(filler)).body.covers.length, 1);
});

test('a photo address that points outside the photo folder is ignored', async () => {
  const { filler, asked } = pictures({});
  own('sneaky', { cover_url: 'https://example.com/covers/../../cache.db' });
  own('elsewhere', { cover_url: 'https://example.com/picture.jpg' });
  await filler.drain('owner');
  assert.deepEqual(asked, []);
});
