import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildQuickQuery, mostLikelyFirst } from './quickSearch.js';

test('each word can be in the title or the artist, so both can be typed together', () => {
  assert.ok(
    buildQuickQuery('pink animals').startsWith(
      '(releasegroup:pink OR artist:pink) AND (releasegroup:animals OR artist:animals OR releasegroup:animals* OR artist:animals*) AND primarytype:(album OR ep)',
    ),
  );
});

test("an artist's studio albums aren't crowded out of the batch by their compilations, which can still be found", () => {
  assert.match(
    buildQuickQuery('pink floyd'),
    / AND \(\(primarytype:\(album OR ep\) NOT secondarytype:\*\)\^20 OR secondarytype:\*\)$/,
  );
});

test("only the last word may be unfinished, as it's still being typed", () => {
  const query = buildQuickQuery('abbey ro');
  assert.match(query, /releasegroup:ro\*/);
  assert.doesNotMatch(query, /abbey\*/);
});

test('nothing typed is read as an instruction to the search', () => {
  assert.match(buildQuickQuery('Love OR Hate'), /releasegroup:or OR artist:or\)/);
  assert.match(buildQuickQuery("What's Going On?"), /releasegroup:what's /);
  assert.match(buildQuickQuery("What's Going On?"), /artist:on\*\)/);
  assert.doesNotMatch(buildQuickQuery('AC/DC: "Live" (1992)'), /[/"]|: /);
  assert.equal(buildQuickQuery(' ?! '), '');
});

test('the album with the most editions comes before exact matches hardly anyone has', () => {
  // Real scores and edition counts for "dark side of the moon".
  const albums = [
    { id: 'Moon Byul', score: 100, count: 4 },
    { id: 'The Flaming Lips', score: 66, count: 7 },
    { id: 'Pink Floyd', score: 63, count: 155 },
  ];
  assert.deepEqual(mostLikelyFirst(albums).map(({ id }) => id), ['Pink Floyd', 'The Flaming Lips', 'Moon Byul']);
});

test('studio albums come before compilations and live albums that match as well', () => {
  const albums = [
    { id: 'live', score: 90, count: 20, 'secondary-types': ['Live'] },
    { id: 'studio', score: 90, count: 15 },
  ];
  assert.deepEqual(mostLikelyFirst(albums).map(({ id }) => id), ['studio', 'live']);
});

test('albums with nothing to go on keep their order', () => {
  assert.deepEqual(mostLikelyFirst([{ id: 'a', score: 50 }, { id: 'b', score: 50 }]).map(({ id }) => id), ['a', 'b']);
});
