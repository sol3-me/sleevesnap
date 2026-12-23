import express from 'express';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { beforeEach, test } from 'node:test';

// These are read when the modules load, so they have to be set first.
const scratchDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sleevesnap-genres-test-'));
process.env.CACHE_DB_PATH = path.join(scratchDir, 'cache.db');
process.env.STORAGE_LOCAL_PATH = path.join(scratchDir, 'covers');

const { db, initDb } = await import('../db.js');
const { collectionRouter } = await import('../routes/collection.js');
const { createAlbumGenreFiller } = await import('./albumGenres.js');

initDb();

function own(userId: string, id: string, releaseGroupId: string | null) {
  db.prepare(
    'INSERT INTO collection (id, user_id, artist, title, release_group_id, genre, date_added) VALUES (?, ?, ?, ?, ?, ?, ?)',
  ).run(id, userId, 'Artist', id, releaseGroupId, 'Album', 1);
}

async function collectionOf(uid: string): Promise<Array<{ id: string; genres?: string[] }>> {
  const app = express();
  app.use((req, _res, next) => {
    req.user = { uid, email: 'someone@example.com' };
    next();
  });
  app.use('/api/collection', collectionRouter);
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  try {
    const res = await fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}/api/collection`);
    return (await res.json()) as Array<{ id: string; genres?: string[] }>;
  } finally {
    server.close();
  }
}

/** A stand-in for MusicBrainz that remembers what it was asked. */
function catalogue(genres: Record<string, string[] | Error>) {
  const asked: string[] = [];
  const fetchGenres = async (id: string) => {
    asked.push(id);
    const found = genres[id] ?? [];
    if (found instanceof Error) throw found;
    return found;
  };
  return { asked, filler: createAlbumGenreFiller({ fetchGenres, pauseMs: 0 }) };
}

beforeEach(() => {
  db.exec('DELETE FROM collection');
  if (db.prepare("SELECT 1 FROM sqlite_master WHERE name = 'album_genres'").get()) db.exec('DELETE FROM album_genres');
});

test('albums get their genres, looked up once however many people own them', async () => {
  own('user-a', 'one', 'rg-1');
  own('user-b', 'two', 'rg-1');
  own('user-a', 'three', 'rg-2');
  const { asked, filler } = catalogue({ 'rg-1': ['heavy metal', 'rock'], 'rg-2': ['jazz'] });
  await filler.drain();
  await filler.drain();

  assert.deepEqual([...asked].sort(), ['rg-1', 'rg-2']);
  const records = await collectionOf('user-a');
  assert.deepEqual(Object.fromEntries(records.map(({ id, genres }) => [id, genres])), {
    one: ['heavy metal', 'rock'],
    three: ['jazz'],
  });
});

test('an album with no genres is not asked about again', async () => {
  own('user-a', 'one', 'rg-1');
  const { asked, filler } = catalogue({ 'rg-1': [] });
  await filler.drain();
  await filler.drain();
  assert.deepEqual(asked, ['rg-1']);
});

test('albums that are not linked to MusicBrainz are left alone', async () => {
  own('user-a', 'one', null);
  own('user-a', 'two', 'rg-2');
  const { asked, filler } = catalogue({ 'rg-2': ['pop'] });
  await filler.drain();
  assert.deepEqual(asked, ['rg-2']);
  assert.equal((await collectionOf('user-a')).find(({ id }) => id === 'one')?.genres, undefined);
});

test('a failed lookup stops the run and is tried again next time', async () => {
  own('user-a', 'one', 'rg-1');
  own('user-a', 'two', 'rg-2');
  const answers: Record<string, string[] | Error> = { 'rg-1': new Error('busy'), 'rg-2': new Error('busy') };
  const { asked, filler } = catalogue(answers);
  await filler.drain();
  assert.equal(asked.length, 1);

  answers['rg-1'] = ['pop'];
  answers['rg-2'] = ['pop'];
  await filler.drain();
  assert.deepEqual((await collectionOf('user-a')).map(({ genres }) => genres), [['pop'], ['pop']]);
});
