import assert from 'node:assert/strict';
import { test } from 'node:test';
import { collectionGridFor } from './collectionGrid.js';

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
