import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  canSaveSelection,
  editionsToSave,
  isAlbumSelected,
  selectAlbum,
  tickedEditions,
  toggleEdition,
  type AlbumSelection,
} from './albumSelection.js';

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

test('an owned edition that is no longer listed is still saved, not lost', () => {
  const edition = (musicBrainzId: string, id: string) => ({ id, musicBrainzId, artist: 'a', title: 't', dateAdded: 0 });
  const saved = editionsToSave(
    { albumId: 'album', editionIds: ['lp', 'delisted'] },
    [edition('lp', 'listed'), edition('cd', 'listed')],
    [edition('lp', 'owned'), edition('delisted', 'owned')],
  );
  assert.deepEqual(saved.map((e) => [e.musicBrainzId, e.id]), [['lp', 'listed'], ['delisted', 'owned']]);
});

// ── Choosing a whole album ─────────────────────────────────────────────────

function selecting(albumId: string, start: AlbumSelection | null = null) {
  const state = { selection: start };
  let found!: (editionId: string | undefined) => void;
  let failed!: (reason: Error) => void;
  const edition = new Promise<string | undefined>((resolve, reject) => ([found, failed] = [resolve, reject]));
  const done = selectAlbum(albumId, edition, (change) => (state.selection = change(state.selection)), 20);
  return { state, found, failed, done };
}
const later = () => new Promise((resolve) => setTimeout(resolve, 40));

test('choosing an album selects it at once, then fills in its edition', async () => {
  const { state, found, done } = selecting('album');
  assert.equal(isAlbumSelected(state.selection, 'album'), true);
  assert.equal(isAlbumSelected(state.selection, 'other'), false);
  assert.equal(canSaveSelection(state.selection, []), false);
  found('lp');
  await done;
  assert.deepEqual(tickedEditions(state.selection, 'album', []), ['lp']);
  assert.equal(canSaveSelection(state.selection, []), true);
});

test('an album can still be saved when its editions fail to load', async () => {
  for (const settle of ['none', 'error'] as const) {
    const { state, found, failed, done } = selecting('album');
    if (settle === 'none') found(undefined);
    else failed(new Error('offline'));
    await done;
    assert.equal(isAlbumSelected(state.selection, 'album'), true);
    assert.equal(canSaveSelection(state.selection, []), true);
    assert.equal(canSaveSelection(state.selection, ['lp']), false);
  }
});

test('slow editions stop holding up the save, and still count if they turn up', async () => {
  const { state, found, done } = selecting('album');
  await later();
  assert.equal(canSaveSelection(state.selection, []), true);
  assert.deepEqual(tickedEditions(state.selection, 'album', []), []);
  found('lp');
  await done;
  assert.deepEqual(tickedEditions(state.selection, 'album', []), ['lp']);
});

test('a late edition never undoes what the user did in the meantime', async () => {
  const { state, found, done } = selecting('album');
  const changed = toggleEdition(state.selection, 'other', [], 'cd');
  state.selection = changed;
  found('lp');
  await done;
  assert.equal(state.selection, changed);
});
