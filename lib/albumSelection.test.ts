import assert from 'node:assert/strict';
import { test } from 'node:test';
import { canSaveSelection, tickedEditions, toggleEdition } from './albumSelection.js';

test('ticking and unticking an edition of a new album', () => {
  const ticked = toggleEdition(null, 'album', [], 'lp');
  assert.deepEqual(tickedEditions(ticked, 'album', []), ['lp']);
  assert.deepEqual(tickedEditions(toggleEdition(ticked, 'album', [], 'lp'), 'album', []), []);
});

test('editions already owned start ticked and stay ticked when another is added', () => {
  assert.deepEqual(tickedEditions(null, 'album', ['lp']), ['lp']);
  assert.deepEqual(toggleEdition(null, 'album', ['lp'], 'reissue').editionIds, ['lp', 'reissue']);
});

test('choosing another album drops the first choice', () => {
  const selection = toggleEdition(toggleEdition(null, 'album', [], 'lp'), 'other', [], 'cd');
  assert.deepEqual(selection, { albumId: 'other', editionIds: ['cd'] });
  assert.deepEqual(tickedEditions(selection, 'album', []), []);
});

test('saving needs an edition ticked and a real change', () => {
  assert.equal(canSaveSelection(null, []), false);
  assert.equal(canSaveSelection({ albumId: 'album', editionIds: [] }, ['lp']), false);
  assert.equal(canSaveSelection({ albumId: 'album', editionIds: ['reissue', 'lp'] }, ['lp', 'reissue']), false);
  assert.equal(canSaveSelection({ albumId: 'album', editionIds: ['lp'] }, []), true);
  assert.equal(canSaveSelection({ albumId: 'album', editionIds: ['lp'] }, ['lp', 'reissue']), true);
  assert.equal(canSaveSelection({ albumId: 'album', editionIds: ['reissue'] }, ['lp']), true);
});
