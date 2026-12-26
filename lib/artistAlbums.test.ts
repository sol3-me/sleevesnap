import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { SearchResultGroup, VinylRecord } from '../types';
import {
  editionHint,
  isJustTicked,
  justFinishedStudioAlbums,
  otherStudioAlbums,
  ownedRecords,
  sectionArtistAlbums,
  studioProgress,
  withSavedAlbum,
} from './artistAlbums.js';

const album = (title: string, ...secondaryTypes: string[]): SearchResultGroup => ({
  releaseGroupId: `group-${title}`,
  title,
  artist: 'Mastodon',
  releaseGroupUrl: '',
  primaryType: 'Album',
  secondaryTypes,
});
const record = (title: string, fields: Partial<VinylRecord> = {}): VinylRecord => ({
  id: `record-${title}`,
  artist: 'Mastodon',
  title,
  dateAdded: 0,
  releaseGroupId: `group-${title}`,
  coverSource: 'musicbrainz',
  coverUrl: `https://coverartarchive.org/release-group/group-${title}/front-500`,
  ...fields,
});

test('studio albums come first, with live albums and compilations kept apart', () => {
  const sections = sectionArtistAlbums([
    album('Live at Brixton', 'Live'),
    album('Remission'),
    album('Jonah Hex', 'Soundtrack'),
    album('Medium Rarities', 'Compilation'),
    album('Leviathan'),
    album('Best of Live', 'Live', 'Compilation'),
  ]);
  assert.deepEqual(
    sections.map(({ heading, groups }) => [heading, groups.map((g) => g.title)]),
    [
      ['Studio albums', ['Remission', 'Leviathan']],
      ['Soundtracks & other', ['Jonah Hex']],
      ['Compilations', ['Medium Rarities', 'Best of Live']],
      ['Live', ['Live at Brixton']],
    ],
  );
});

test('progress counts studio albums, whichever edition is owned', () => {
  const groups = [album('Remission'), album('Leviathan'), album('Live at Brixton', 'Live')];
  const collection = [
    record('Leviathan', { musicBrainzId: 'cd' }),
    record('Leviathan', { id: 'second', musicBrainzId: 'lp' }),
    record('Live at Brixton'),
  ];
  assert.deepEqual(studioProgress(groups, false, collection), { owned: 1, total: 2 });
});

test('progress stays hidden until every studio album has loaded', () => {
  const studio = [album('Remission'), album('Leviathan')];
  assert.equal(studioProgress(studio, true, []), null);
  // Studio albums arrive first, so anything else means they are all here.
  assert.deepEqual(studioProgress([...studio, album('Live at Brixton', 'Live')], true, []), { owned: 0, total: 2 });
  assert.equal(studioProgress([], false, []), null);
});

test('an album owns all its editions, and older records with no album id match by name', () => {
  const lp = record('Leviathan', { id: 'lp' });
  const cd = record('Leviathan', { id: 'cd' });
  const unlinked = record(' leviathan', { id: 'old', releaseGroupId: undefined });
  const other = record('Remission');
  assert.deepEqual(
    ownedRecords([lp, other, cd, unlinked], album('Leviathan')).map((r) => r.id),
    ['lp', 'cd', 'old'],
  );
});

test('only an album that was just ticked can be unticked without asking', () => {
  assert.equal(isJustTicked([record('Leviathan')]), true);
  const worthAsking: Partial<VinylRecord>[] = [
    { musicBrainzId: 'lp' },
    { notes: 'Signed' },
    { coverSource: 'user' },
    { coverUrl: '/covers/scans/1.jpg' },
    { thumbnailUrl: '/covers/captures/1.jpg' },
  ];
  for (const fields of worthAsking) {
    assert.equal(isJustTicked([record('Leviathan', fields)]), false, JSON.stringify(fields));
  }
  assert.equal(isJustTicked([record('Leviathan'), record('Leviathan', { id: 'second' })]), false);
  assert.equal(isJustTicked([]), false);
});

test("saving an album replaces that album's records and leaves the rest", () => {
  const collection = [record('Remission'), record('Leviathan', { id: 'ticked' })];
  const saved = [record('Leviathan', { id: 'lp', musicBrainzId: 'lp' }), record('Leviathan', { id: 'cd', musicBrainzId: 'cd' })];
  assert.deepEqual(withSavedAlbum(collection, saved).map((r) => r.id).sort(), ['cd', 'lp', 'record-Remission']);
});

test('only adding the last missing studio album finishes the set', () => {
  assert.equal(justFinishedStudioAlbums({ owned: 8, total: 9 }, { owned: 9, total: 9 }), true);
  assert.equal(justFinishedStudioAlbums({ owned: 7, total: 9 }, { owned: 8, total: 9 }), false);
  assert.equal(justFinishedStudioAlbums({ owned: 9, total: 9 }, { owned: 9, total: 9 }), false);
  assert.equal(justFinishedStudioAlbums({ owned: 9, total: 9 }, { owned: 8, total: 9 }), false);
  // Opening the page of an artist whose albums are all owned already.
  assert.equal(justFinishedStudioAlbums(null, { owned: 9, total: 9 }), false);
  assert.equal(justFinishedStudioAlbums({ owned: 8, total: 9 }, null), false);
});

test('editions explain why a ticked album has none ticked', () => {
  assert.match(editionHint(true, 0) ?? '', /any edition counts/i);
  assert.match(editionHint(false, 0) ?? '', /adds the album/i);
  assert.equal(editionHint(true, 1), null);
});

test("the rest of an artist's studio albums leaves out the one just added, and any already owned", () => {
  const groups = [album('Remission'), album('Leviathan'), album('Crack the Skye'), album('Live at Brixton', 'Live')];
  const others = otherStudioAlbums(groups, [record('Remission')], 'group-Leviathan');
  assert.deepEqual(others.map(({ title }) => title), ['Crack the Skye']);
});
