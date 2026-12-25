import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { ScanVisionSuggestion } from '../types.js';
import { coversFromScan, withMatchesFirst } from './coverMatches.js';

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

const guess = (found: typeof groups, more: Partial<ScanVisionSuggestion> = {}): ScanVisionSuggestion => ({ title: '', artist: '', confidence: 0.5, matchedGroups: found, ...more });

test("a guess's covers aren't compared again when the scan already did", () => {
  const compared = guess([groups[0]!], { coverMatchIds: ['a'] });
  const notCompared = guess([groups[1]!]);
  const similar = guess([], { similarGroups: [groups[2]!], coverMatchIds: [] });
  const guesses = [compared, notCompared, similar];
  const known = (...found: typeof groups) => coversFromScan(guesses, found);
  assert.deepEqual(known(groups[0]!), { matches: ['a'], isMatchedElsewhere: false });
  assert.deepEqual(known(groups[2]!), { matches: [], isMatchedElsewhere: true });
  assert.deepEqual(known(groups[1]!), { matches: undefined, isMatchedElsewhere: true });
  assert.deepEqual(known(groups[0]!, groups[1]!), { matches: undefined, isMatchedElsewhere: true }, 'a new search');
});
