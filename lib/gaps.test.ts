import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { OwnedArtist, SearchResultGroup, VinylRecord } from '../types';
import { toAlbums } from './albums.js';
import { addGapsRows, artistFinishedBy, closestToDone, gapsThatFit, isFinished, isStarted } from './gaps.js';

const group = (id: string, artist: string): SearchResultGroup => ({ releaseGroupId: id, title: id, artist, releaseGroupUrl: '' });
const record = (id: string, artist: string, year: string): VinylRecord => ({ id: `record-${id}`, releaseGroupId: id, title: id, artist, year, dateAdded: 1 });
const artist = (name: string, ownedIds: string[], studio: string[]): OwnedArtist => ({
  id: name,
  name,
  ownedIds,
  studioAlbums: studio.map((id) => group(id, name)),
});
const COLLECTION = [record('relics', 'Pink Floyd', '1971'), record('moon', 'Pink Floyd', '1973'), record('abbey', 'The Beatles', '1969')];
const FLOYD = artist('Pink Floyd', ['moon', 'relics'], ['meddle', 'moon', 'animals']);
const BEATLES = artist('The Beatles', ['abbey'], ['abbey']);
const rowsFor = (artists: OwnedArtist[], rows = [] as ReturnType<typeof addGapsRows>) => addGapsRows(rows, artists, toAlbums(COLLECTION), COLLECTION);

test("each artist has a row, filed as on the shelf, with what's owned and what's missing", () => {
  assert.deepEqual(rowsFor([FLOYD, BEATLES]).map(({ name, ownedIds, missing, total }) => [name, ownedIds, missing.map(({ title }) => title), total]), [
    ['The Beatles', ['abbey'], [], 1],
    ['Pink Floyd', ['relics', 'moon'], ['meddle', 'animals'], 3],
  ]);
});

test('artists that arrive later go at the end, and rows already there never change', () => {
  const first = rowsFor([FLOYD]);
  const bigger = artist('Pink Floyd', ['moon', 'relics', 'meddle'], ['meddle', 'moon', 'animals', 'new']);
  const next = rowsFor([BEATLES, bigger], first);
  assert.deepEqual(next.map(({ name }) => name), ['Pink Floyd', 'The Beatles']);
  assert.equal(next[0], first[0]);
  assert.equal(rowsFor([BEATLES, bigger], next), next, 'nothing new changes nothing');
});

test('an artist with no studio albums has no gaps to show', () => {
  assert.deepEqual(rowsFor([artist('Live Only', ['x'], [])]), []);
});

test("gaps fill the artist's last row, leaving a place to open the rest", () => {
  assert.equal(gapsThatFit(1, 10, 4), 2);
  assert.equal(gapsThatFit(1, 3, 4), 3, 'all of them when they fit');
  assert.equal(gapsThatFit(3, 10, 4), 4, 'a row more when there is only room for the button');
  assert.equal(gapsThatFit(4, 10, 4), 3);
});

test("artists you've started come closest to done first, without those you've finished or only have a compilation by", () => {
  const queen = artist('Queen', ['a', 'b'], ['a', 'b', 'c']);
  const collection = [...COLLECTION, record('a', 'Queen', '1'), record('b', 'Queen', '2'), record('hits', 'ABBA', '3')];
  const rows = addGapsRows([], [FLOYD, BEATLES, queen, artist('ABBA', ['hits'], ['arrival'])], toAlbums(collection), collection, closestToDone);
  assert.deepEqual(rows.filter(isStarted).map(({ name }) => name), ['Queen', 'Pink Floyd']);
});

test('an artist is finished once every studio album is owned', () => {
  const queen = artist('Queen', ['a', 'b'], ['a', 'b']);
  const collection = [...COLLECTION, record('a', 'Queen', '1'), record('b', 'Queen', '2')];
  const rows = addGapsRows([], [FLOYD, queen], toAlbums(collection), collection);
  assert.deepEqual(rows.filter(isFinished).map(({ name }) => name), ['Queen']);
});

test('adding the last missing studio album finishes its artist, and nothing else does', () => {
  const queen = artist('Queen', ['a', 'hits'], ['a', 'b']);
  const [a, b, hits] = [record('a', 'Queen', '1'), record('b', 'Queen', '2'), record('hits', 'Queen', '3')];
  assert.equal(artistFinishedBy('b', [FLOYD, queen], [a, b])?.name, 'Queen');
  assert.equal(artistFinishedBy('a', [FLOYD, queen], [a, hits]), undefined, 'one is still missing');
  assert.equal(artistFinishedBy('hits', [FLOYD, queen], [a, b, hits]), undefined, 'a compilation is not one of the set');
  assert.equal(artistFinishedBy('unheard-of', [FLOYD, queen], [a, b]), undefined);
});
