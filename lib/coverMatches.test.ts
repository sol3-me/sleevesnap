import assert from 'node:assert/strict';
import { test } from 'node:test';
import { withMatchesFirst } from './coverMatches.js';

const groups = ['a', 'b', 'c', 'd'].map((id) => ({ releaseGroupId: id, title: id, artist: '', releaseGroupUrl: '' }));
const order = (matches: string[]) => withMatchesFirst(groups, matches).map(({ releaseGroupId }) => releaseGroupId).join('');

test('albums whose cover looks like the photo come first, and the rest keep their order', () => {
  assert.equal(order(['c']), 'cabd');
  assert.equal(order(['d', 'b']), 'bdac', 'two albums sharing a cover stay in the order the names put them');
  assert.equal(order([]), 'abcd');
});

test('an album only the cover search found is put on top, once', () => {
  const extra = { ...groups[0], releaseGroupId: 'x', title: 'x' };
  const ids = withMatchesFirst(groups, ['x'], [extra, groups[1]]).map(({ releaseGroupId }) => releaseGroupId).join('');
  assert.equal(ids, 'xabcd');
});
