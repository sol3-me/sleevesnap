import express from 'express';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { beforeEach, test } from 'node:test';

// db.ts reads CACHE_DB_PATH when it's loaded, so this comes first.
process.env.CACHE_DB_PATH = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'sleevesnap-similar-test-')), 'cache.db');
const { db, initDb } = await import('../db.js');
const { createSimilarAlbums } = await import('./similarAlbums.js');
const { createSimilarAlbumsRouter } = await import('../routes/similarAlbums.js');
initDb();
beforeEach(() => void db.exec('DELETE FROM artist_best_albums; DELETE FROM album_artists'));

const DAY = 24 * 60 * 60 * 1000;
const named = (id: string) => ({ id, name: id.toUpperCase() });
const LIKE: Record<string, string[]> = { floyd: ['genesis', 'yes', 'silent'], queen: ['yes', 'elo'] };
const BEST: Record<string, string[]> = { genesis: ['foxtrot', 'selling'], yes: ['fragile'], elo: ['discovery'], silent: [] };
const album = (id: string) => ({ releaseGroupId: id, title: id, artist: '', releaseGroupUrl: '' });

function similarAlbums({ now = () => 0 }: { now?: () => number } = {}) {
  const asked: string[] = [];
  const similarTo = createSimilarAlbums({
    findArtist: async (albumId) => {
      asked.push(`who made ${albumId}`);
      return albumId === 'moon' ? named('floyd') : albumId === 'opera' ? named('queen') : null;
    },
    similarTo: async (artistId) => LIKE[artistId]!.map(named),
    fetchBestAlbums: async (artistIds) => {
      asked.push(`best of ${artistIds.join(', ')}`);
      return new Map(artistIds.map((id) => [id, BEST[id]!.map(album)]));
    },
    now,
  });
  const titles = async (albumId: string) => (await similarTo(albumId)).map(({ name, albums }) => `${name}: ${albums.map(({ title }) => title)}`);
  return { asked, titles };
}

test('the closest artists come first, each with their best-known albums, leaving out any without one', async () => {
  assert.deepEqual(await similarAlbums().titles('moon'), ['GENESIS: foxtrot,selling', 'YES: fragile']);
});

test("an album by no one in particular isn't like anything", async () => {
  const { asked, titles } = similarAlbums();
  assert.deepEqual(await titles('now'), []);
  assert.deepEqual(asked, ['who made now']);
});

test('an artist is only looked up once a month, whichever album they are like', async () => {
  let now = 0;
  const { asked, titles } = similarAlbums({ now: () => now });
  await titles('moon');
  await titles('moon');
  assert.deepEqual(await titles('opera'), ['YES: fragile', 'ELO: discovery']);
  assert.deepEqual(asked.filter((what) => what.startsWith('best')), ['best of genesis, yes, silent', 'best of elo']);
  now = 31 * DAY;
  await titles('opera');
  assert.equal(asked.at(-1), 'best of yes, elo');
});

test('who made an owned album is usually known already', async () => {
  db.prepare("INSERT INTO album_artists (release_group_id, artist_id, artist_name, fetched_at) VALUES ('mine', 'queen', 'QUEEN', 0)").run();
  const { asked, titles } = similarAlbums();
  assert.equal((await titles('mine')).length, 2);
  assert.deepEqual(asked, ['best of yes, elo']);
});

test('the route needs a real album id, and says when the lookup fails', async () => {
  const id = '00000000-0000-4000-8000-000000000001';
  const ask = async (albumId: string, similarTo: () => Promise<never[]>) => {
    const server = express().use('/', createSimilarAlbumsRouter(similarTo)).listen(0, '127.0.0.1');
    await new Promise((resolve) => server.once('listening', resolve));
    try {
      const res = await fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}/${albumId}`);
      return [res.status, await res.json().catch(() => null)];
    } finally {
      server.close();
    }
  };
  assert.deepEqual(await ask(id, async () => []), [200, { artists: [] }]);
  assert.equal((await ask('nonsense', async () => []))[0], 400);
  assert.equal((await ask(id, async () => Promise.reject(new Error('busy'))))[0], 502);
});
