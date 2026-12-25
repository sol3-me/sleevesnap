import assert from 'node:assert/strict';
import { test } from 'node:test';
import { collectionGridFor, COVERS_SHOWN_AT_FIRST, nextCardSize } from './collectionGrid.js';

test('the two smallest sizes fit many more covers per row, on phones and on wide screens', () => {
  assert.equal(collectionGridFor('XXS', true).gridTemplateColumns, 'repeat(7, minmax(0, 1fr))');
  assert.equal(collectionGridFor('XS', true).gridTemplateColumns, 'repeat(5, minmax(0, 1fr))');
  assert.equal(collectionGridFor('XXS', false).gridTemplateColumns, 'repeat(auto-fill, minmax(72px, 1fr))');
  assert.equal(collectionGridFor('XS', false).gridTemplateColumns, 'repeat(auto-fill, minmax(112px, 1fr))');
});

test('the two smallest sizes show only the cover', () => {
  for (const size of ['XXS', 'XS'] as const) {
    assert.equal(collectionGridFor(size, true).density, 'cover', size);
    assert.equal(collectionGridFor(size, false).density, 'cover', size);
  }
});

test('on mobile each card size sets how many records fit per row', () => {
  assert.equal(collectionGridFor('S', true).gridTemplateColumns, 'repeat(4, minmax(0, 1fr))');
  assert.equal(collectionGridFor('M', true).gridTemplateColumns, 'repeat(3, minmax(0, 1fr))');
  assert.equal(collectionGridFor('L', true).gridTemplateColumns, 'repeat(2, minmax(0, 1fr))');
});

test('mobile cards with words get smaller text as they get narrower', () => {
  assert.equal(collectionGridFor('S', true).density, 'small');
  assert.equal(collectionGridFor('M', true).density, 'compact');
  assert.equal(collectionGridFor('L', true).density, 'full');
});

test('desktop keeps fixed-width columns and full detail from S up', () => {
  assert.equal(collectionGridFor('S', false).gridTemplateColumns, 'repeat(auto-fill, minmax(180px, 1fr))');
  assert.equal(collectionGridFor('M', false).gridTemplateColumns, 'repeat(auto-fill, minmax(240px, 1fr))');
  assert.equal(collectionGridFor('L', false).gridTemplateColumns, 'repeat(auto-fill, minmax(360px, 1fr))');
  for (const size of ['S', 'M', 'L'] as const) {
    assert.equal(collectionGridFor(size, false).density, 'full');
  }
});

test('covers go up and down one size at a time, and stop at the ends', () => {
  assert.equal(nextCardSize('M', -1), 'S');
  assert.equal(nextCardSize('S', -1), 'XS');
  assert.equal(nextCardSize('XS', -1), 'XXS');
  assert.equal(nextCardSize('XXS', -1), undefined);
  assert.equal(nextCardSize('XXS', 1), 'XS');
  assert.equal(nextCardSize('M', 1), 'L');
  assert.equal(nextCardSize('L', 1), undefined);
});

test('the grid starts with the whole collection, not one shelf of it', () => {
  assert.equal(COVERS_SHOWN_AT_FIRST, 'all');
});
