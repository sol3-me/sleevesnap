import assert from 'node:assert/strict';
import { test } from 'node:test';
import { collectionGridFor } from './collectionGrid.js';

test('on mobile each card size sets how many records fit per row', () => {
  assert.equal(collectionGridFor('S', true).gridTemplateColumns, 'repeat(4, minmax(0, 1fr))');
  assert.equal(collectionGridFor('M', true).gridTemplateColumns, 'repeat(3, minmax(0, 1fr))');
  assert.equal(collectionGridFor('L', true).gridTemplateColumns, 'repeat(2, minmax(0, 1fr))');
});

test('mobile cards get smaller text as they get narrower, but always say what the album is', () => {
  assert.equal(collectionGridFor('S', true).density, 'small');
  assert.equal(collectionGridFor('M', true).density, 'compact');
  assert.equal(collectionGridFor('L', true).density, 'full');
});

test('desktop keeps fixed-width columns and full detail at every size', () => {
  assert.equal(collectionGridFor('S', false).gridTemplateColumns, 'repeat(auto-fill, minmax(180px, 180px))');
  assert.equal(collectionGridFor('M', false).gridTemplateColumns, 'repeat(auto-fill, minmax(240px, 240px))');
  assert.equal(collectionGridFor('L', false).gridTemplateColumns, 'repeat(auto-fill, minmax(360px, 360px))');
  for (const size of ['S', 'M', 'L'] as const) {
    assert.equal(collectionGridFor(size, false).density, 'full');
  }
});
