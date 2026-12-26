import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { beforeEach, test } from 'node:test';

// db.ts reads CACHE_DB_PATH when it's loaded, so this comes first.
process.env.CACHE_DB_PATH = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'sleevesnap-artists-test-')), 'cache.db');
const { db, initDb } = await import('../db.js');
const { createOwnedArtistFiller, readOwnedArtists } = await import('./ownedArtists.js');
initDb();

const DAY = 24 * 60 * 60 * 1000;
const VARIOUS_ARTISTS = '89ad4ac3-39f7-470e-963a-56509c546377';
const ARTISTS: Record<string, { id: string; name: string }> = {
  moon: { id: 'floyd', name: 'Pink Floyd' },
  relics: { id: 'floyd', name: 'Pink Floyd' },
  opera: { id: 'queen', name: 'Queen' },
  now: { id: VARIOUS_ARTISTS, name: 'Various Artists' },
};
const MADE: Record<string, string[]> = { floyd: ['meddle', 'moon', 'animals'], queen: ['opera'] };
const album = (id: string) => ({ releaseGroupId: id, title: id, artist: '', releaseGroupUrl: '' });

function own(userId: string, ...albumIds: Array<string | null>) {
  for (const id of albumIds) {
    db.prepare('INSERT INTO collection (id, user_id, artist, title, release_group_id, date_added) VALUES (?, ?, ?, ?, ?, ?)').run(
      `${userId}-${id}`, userId, 'Artist', id ?? 'Unmatched', id, 1,
    );
  }
}

/** A stand-in for MusicBrainz that remembers what it was asked. */
function musicBrainz({ isBusy = () => false, now = () => 0 }: { isBusy?: (artistId: string) => boolean; now?: () => number } = {}) {
  const asked: string[] = [];
  const filler = createOwnedArtistFiller({
    findArtists: async (albumIds) => {
      asked.push(`who made ${[...albumIds].sort().join(', ')}`);
      return new Map(albumIds.flatMap((id) => (ARTISTS[id] ? [[id, ARTISTS[id]] as const] : [])));
    },
    fetchStudioAlbums: async (artistId) => {
      asked.push(artistId);
      if (isBusy(artistId)) throw new Error('busy');
      return MADE[artistId]!.map(album);
    },
    pauseMs: 0,
    now,
  });
  return { asked, filler };
}
const summary = (userId: string) =>
  readOwnedArtists(userId).artists.map(({ name, ownedIds, studioAlbums }) => `${name}: has ${[...ownedIds].sort()} of ${studioAlbums.map(({ title }) => title)}`);

beforeEach(() => {
  for (const table of ['collection', 'album_artists', 'artist_studio_albums']) db.exec(`DELETE FROM ${table}`);
});

test("lists each artist's studio albums beside what's owned, for that person only", async () => {
  own('user-a', 'moon', 'relics', 'opera');
  own('user-b', 'opera');
  await musicBrainz().filler.drain();
  assert.deepEqual(summary('user-a').sort(), ['Pink Floyd: has moon,relics of meddle,moon,animals', 'Queen: has opera of opera']);
  assert.deepEqual(summary('user-b'), ['Queen: has opera of opera']);
});

test('looks up who made every album in one go, and each artist once however many people own them', async () => {
  own('user-a', 'moon', 'opera');
  own('user-b', 'relics', 'moon');
  const { asked, filler } = musicBrainz();
  await filler.drain();
  await filler.drain();
  assert.deepEqual([asked[0], ...asked.slice(1).sort()], ['who made moon, opera, relics', 'floyd', 'queen']);
});

test("albums by various artists, gone from MusicBrainz or never matched have no artist, and aren't asked about again", async () => {
  own('user-a', 'now', 'gone', null);
  const { asked, filler } = musicBrainz();
  await filler.drain();
  await filler.drain();
  assert.deepEqual(asked, ['who made gone, now']);
  assert.deepEqual(readOwnedArtists('user-a'), { artists: [], waiting: 0 });
});

test('says how much is still to come while it is being looked up', async () => {
  own('user-a', 'moon', 'relics', 'opera');
  assert.equal(readOwnedArtists('user-a').waiting, 3);
  await musicBrainz({ isBusy: (id) => id === 'queen' }).filler.drain();
  assert.equal(readOwnedArtists('user-a').waiting, 1);
  assert.deepEqual(summary('user-a'), ['Pink Floyd: has moon,relics of meddle,moon,animals']);
});

test('one artist that fails does not hold up the rest, and is tried again next time', async () => {
  own('user-a', 'moon', 'opera');
  let isBusy = true;
  const { filler } = musicBrainz({ isBusy: (id) => isBusy && id === 'floyd' });
  await filler.drain();
  assert.deepEqual(summary('user-a'), ['Queen: has opera of opera']);
  isBusy = false;
  await filler.drain();
  assert.equal(readOwnedArtists('user-a').waiting, 0);
});

test('an artist is looked up again after a month, showing the old list until then', async () => {
  own('user-a', 'opera');
  let now = 0;
  const { asked, filler } = musicBrainz({ now: () => now });
  await filler.drain();
  now = 29 * DAY;
  await filler.drain();
  assert.equal(asked.length, 2);
  now = 31 * DAY;
  assert.deepEqual(summary('user-a'), ['Queen: has opera of opera']);
  await filler.drain();
  assert.equal(asked.length, 3);
});
