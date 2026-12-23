import express from 'express';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { beforeEach, test } from 'node:test';
import type { DetailsSource, RecordDetails } from './recordDetails.js';

// Read when the modules load, so it has to be set first.
process.env.CACHE_DB_PATH = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'sleevesnap-details-test-')), 'cache.db');

const { db, initDb } = await import('../db.js');
const { createRecordDetailsRouter } = await import('./recordDetails.js');
const { toRecordDetails } = await import('../services/search/recordDetails.js');

initDb();

function own(userId: string, id: string, releaseId: string | null, releaseGroupId: string | null) {
  db.prepare(
    'INSERT INTO collection (id, user_id, artist, title, musicbrainz_id, release_group_id, date_added) VALUES (?, ?, ?, ?, ?, ?, ?)',
  ).run(id, userId, 'Artist', id, releaseId, releaseGroupId, 1);
}

beforeEach(() => {
  db.exec('DELETE FROM collection');
  if (db.prepare("SELECT 1 FROM sqlite_master WHERE name = 'record_details'").get()) db.exec('DELETE FROM record_details');
});

const DETAILS: RecordDetails = { songs: [{ number: 'A1', disc: 1, title: 'Airbag', seconds: 284 }], label: 'Parlophone' };

function setUp(answer: () => RecordDetails | null = () => DETAILS) {
  const asked: DetailsSource[] = [];
  const router = createRecordDetailsRouter({
    fetchDetails: async (source) => {
      asked.push(source);
      return answer();
    },
  });
  const get = async (uid: string, id: string) => {
    const app = express();
    app.use((req, _res, next) => {
      req.user = { uid, email: 'someone@example.com' };
      next();
    });
    app.use('/api/records', router);
    const server = http.createServer(app);
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    try {
      const res = await fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}/api/records/${id}/details`);
      return { status: res.status, body: await res.json().catch(() => null) };
    } finally {
      server.close();
    }
  };
  return { asked, get };
}

test('a record has the songs and label of its own edition, looked up only once for everyone', async () => {
  own('user-a', 'mine', 'release-1', 'group-1');
  own('user-b', 'theirs', 'release-1', 'group-1');
  const { asked, get } = setUp();
  assert.deepEqual(await get('user-a', 'mine'), { status: 200, body: DETAILS });
  assert.deepEqual((await get('user-b', 'theirs')).body, DETAILS);
  assert.deepEqual(asked, [{ releaseId: 'release-1' }]);
});

test('without an edition, the songs come from the album', async () => {
  own('user-a', 'mine', null, 'group-1');
  const { asked, get } = setUp();
  assert.equal((await get('user-a', 'mine')).status, 200);
  assert.deepEqual(asked, [{ releaseGroupId: 'group-1' }]);
});

test("a record that isn't linked to MusicBrainz has no songs", async () => {
  own('user-a', 'mine', null, null);
  const { asked, get } = setUp();
  assert.deepEqual(await get('user-a', 'mine'), { status: 200, body: { songs: [] } });
  assert.deepEqual(asked, []);
});

test("nobody can read someone else's record", async () => {
  own('user-b', 'theirs', 'release-1', 'group-1');
  const { asked, get } = setUp();
  assert.deepEqual(await get('user-a', 'theirs'), { status: 404, body: { error: 'Record not found' } });
  assert.deepEqual(asked, []);
});

test('a failed lookup is reported and tried again next time', async () => {
  own('user-a', 'mine', 'release-1', 'group-1');
  let isBusy = true;
  const { asked, get } = setUp(() => {
    if (isBusy) throw new Error('MusicBrainz answered 503');
    return DETAILS;
  });
  assert.equal((await get('user-a', 'mine')).status, 502);
  isBusy = false;
  assert.deepEqual((await get('user-a', 'mine')).body, DETAILS);
  assert.equal(asked.length, 2);
});

test('an edition MusicBrainz no longer has is an answer, not a failure', async () => {
  own('user-a', 'mine', 'release-1', 'group-1');
  const { get } = setUp(() => null);
  assert.deepEqual(await get('user-a', 'mine'), { status: 200, body: { songs: [] } });
});

// ---- Reading MusicBrainz's answer

const RELEASE = {
  barcode: '724385522918',
  'label-info': [{ 'catalog-number': 'NODATA 02', label: { name: 'Parlophone' } }],
  media: [
    { position: 1, format: '12" Vinyl', tracks: [{ number: 'A1', title: 'Airbag', length: 284400 }, { number: 'A2', title: 'Paranoid Android', length: null }] },
    { position: 2, format: '12" Vinyl', tracks: [{ number: 'C1', title: 'Fitter Happier', length: 117000 }] },
  ],
};

test('songs keep their side, disc and length', () => {
  assert.deepEqual(toRecordDetails(RELEASE), {
    songs: [
      { number: 'A1', disc: 1, title: 'Airbag', seconds: 284 },
      { number: 'A2', disc: 1, title: 'Paranoid Android', seconds: undefined },
      { number: 'C1', disc: 2, title: 'Fitter Happier', seconds: 117 },
    ],
    label: 'Parlophone',
    catalogNumber: 'NODATA 02',
    barcode: '724385522918',
  });
});

test('a release with nothing filled in still reads', () => {
  assert.deepEqual(toRecordDetails({}).songs, []);
  assert.equal(toRecordDetails({ barcode: '' }).barcode, undefined);
});
