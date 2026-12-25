import assert from 'node:assert/strict';
import { test } from 'node:test';
import { VinylRecord } from '../types';
import { findOwnedAlbum, ownedAlbumId } from './ownedAlbum.js';

const record = (fields: Partial<VinylRecord>): VinylRecord => ({
  id: 'r1',
  artist: 'Radiohead',
  title: 'OK Computer',
  dateAdded: 0,
  ...fields,
});
const album = { releaseGroupId: 'group-1', artist: 'Radiohead', title: 'OK Computer' };

test('owning any edition of an album means the album is owned', () => {
  const deluxe = record({ title: 'OK Computer OKNOTOK 1997 2017', releaseGroupId: 'group-1' });
  assert.equal(findOwnedAlbum([record({ id: 'other', title: 'Kid A', releaseGroupId: 'group-2' }), deluxe], album), deluxe);
});

test('a different album is not owned, even with the same artist and title', () => {
  assert.equal(findOwnedAlbum([record({ releaseGroupId: 'group-1' })], { ...album, title: 'Kid A', releaseGroupId: 'group-2' }), undefined);
  assert.equal(findOwnedAlbum([record({ releaseGroupId: 'group-2' })], album), undefined);
});

test('older records saved without an album id match on artist and title, ignoring case and spacing', () => {
  const old = record({ artist: ' radiohead', title: 'Ok Computer ' });
  assert.equal(findOwnedAlbum([old], album), old);
  assert.equal(findOwnedAlbum([record({ title: 'Kid A' })], album), undefined);
});

test('an owned album is linked to by its album id, or by the record when it has none', () => {
  assert.equal(ownedAlbumId([record({ id: 'mine', releaseGroupId: 'group-1' })], album), 'group-1');
  assert.equal(ownedAlbumId([record({ id: 'mine' })], album), 'mine');
  assert.equal(ownedAlbumId([], album), undefined);
});
