import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { SimilarArtistAlbums, VinylRecord } from '../types';
import { toAlbums } from './albums.js';
import { pickSeeds, pickSuggestions } from './suggestions.js';

const record = (id: string, artist: string, releaseGroupId?: string): VinylRecord => ({ id, artist, title: id, releaseGroupId, dateAdded: 1 });
const like = (name: string, ...ids: string[]): SimilarArtistAlbums => ({
  id: name,
  name,
  albums: ids.map((id) => ({ releaseGroupId: id, title: id, artist: name, releaseGroupUrl: '' })),
});
const titles = (groups: Array<{ title: string }>) => groups.map(({ title }) => title);

test("suggests each artist's best album you don't have, closest artist first", () => {
  const similar = [like('Genesis', 'foxtrot', 'selling'), like('Yes', 'fragile'), like('ELO', 'discovery')];
  const collection = [record('1', 'Genesis', 'foxtrot'), record('2', 'Yes', 'fragile')];
  assert.deepEqual(titles(pickSuggestions(similar, collection)), ['selling', 'discovery']);
});

test('nothing is suggested twice on a page, and there are never more than eight', () => {
  const similar = [like('Yes', 'fragile', 'close'), ...Array.from({ length: 10 }, (_, i) => like(`Artist ${i}`, `album ${i}`))];
  const found = titles(pickSuggestions(similar, [], new Set(['fragile'])));
  assert.equal(found.length, 8);
  assert.deepEqual(found.slice(0, 2), ['close', 'album 0']);
});

const ALBUMS = toAlbums(Array.from({ length: 20 }, (_, i) => record(`r${i}`, `Artist ${i % 5}`, `album-${i}`)));

test('suggestions start from a few albums by different artists, the same ones all day', () => {
  const today = pickSeeds(ALBUMS, 100, 3);
  assert.equal(new Set(today.map(({ artist }) => artist)).size, 3);
  assert.deepEqual(pickSeeds([...ALBUMS].reverse(), 100, 3), today, 'however the collection is sorted');
  const week = new Set(Array.from({ length: 7 }, (_, day) => pickSeeds(ALBUMS, day, 3).map(({ id }) => id).join()));
  assert.ok(week.size > 3, 'and others on other days');
});

test("an album that isn't matched can't be a start", () => {
  assert.deepEqual(pickSeeds(toAlbums([record('r', 'Someone')]), 1, 3), []);
});
